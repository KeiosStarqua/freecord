// Public Native facade: owns the identity/room store, runs independent calls
// concurrently (serializing writes per resource) and composes the domain
// modules under ./native/. Domain logic lives in those modules; this class
// keeps state, lifecycle and thin method delegates.
import { Transport } from './transport.ts'
import { Registry, compat } from './resolver.ts'
import { refreshRegistry } from './release.ts'
import type { RegistryState, NativeStore, Scope, User, Policy, Row, Doc, Space, VaultContext, OutboxRecord, Draft, CachedDoc, PreserveRoomState } from './types.ts'
import {
  check,
  isKey,
  allScopes,
  RECONCILE_KEY,
  GLOBAL_KEY,
  OUTBOX_KEY,
  RETENTION_KEY,
  PRESERVE_KEY,
} from './helpers.ts'
import { PAGE_SOFT_ENTRIES, PAGE_HARD_ENTRIES } from './pagination.ts'
import * as records from './native/records.ts'
import * as vault from './native/vault.ts'
import * as paging from './native/paging.ts'
import * as outbox from './native/outbox.ts'
import * as retentionOps from './native/retention-ops.ts'
import * as community from './native/community.ts'
import * as snapshotOps from './native/snapshot.ts'
import * as globalOps from './native/global.ts'
import * as globalSnapshot from './native/global-snapshot.ts'
import * as readOps from './native/read.ts'
import * as presenceOps from './native/presence-global.ts'
import * as mediaOps from './native/media.ts'
import * as discoverOps from './native/discover-ops.ts'
import * as dispatchOps from './native/dispatch.ts'

export { check, allScopes }

export interface NativeOptions {
  wasm: Uint8Array
  url: string
  store?: NativeStore | null
  legacy?: (string | Uint8Array)[]
  registry?: unknown
  releaseWasm?: Uint8Array | null
  delegateWasm?: Uint8Array | null
  preserveWasm?: Uint8Array | null
  mediaWasm?: Uint8Array | null
  discoverWasm?: Uint8Array | null
  opts?: any
}

// Snapshot/read-only ops must never wait behind a slow missing-contract probe.
// Writes serialize only per room/global/state resource, so different rooms run
// in parallel and reads/snapshots stay responsive.
const CONCURRENT_OPS = new Set([
  'snapshot',
  'g-snapshot',
  'g-lookup',
  'rooms',
  'lookup',
  'history',
  'discover-list',
  'discover-info',
  'invite',
  'bans',
])

function callLock(op: string, p: any): string | null {
  if (CONCURRENT_OPS.has(op)) return null
  if (op === 'g-mark-read') return 'read_state'
  if (op === 'g-presence') return 'presence'
  if (op.startsWith('g-')) return 'global'
  if (['create', 'accept', 'claim', 'join-public'].includes(op)) return 'state'
  if (op === 'discover-set' || op === 'apply') return p?.owner ? 'room:' + p.owner : 'state'
  if (p?.room) return 'room:' + p.room
  return 'state'
}

export class Native {
  url: string
  releaseWasm: Uint8Array | null
  delegateWasm: Uint8Array | null
  preserveWasm: Uint8Array | null
  mediaWasm: Uint8Array | null
  discoverWasm: Uint8Array | null
  mediaTransport: any
  discoverNet: Transport | null
  registry: RegistryState | null
  storage: NativeStore | null
  users: Record<string, User>
  reconcile: any
  global: { seed: string } | null
  listeners: Set<(id: string | null) => void>
  cache: Map<string, CachedDoc>
  changes: Map<string, number>
  locks: Map<string, Promise<void>>
  gEnsureTask: Promise<{ seed: string; owner: string }> | null
  bgTail: Promise<any>
  delivering: Map<string, Promise<any>>
  outbox: Map<string, OutboxRecord>
  retention: Record<string, any>
  preserve: Record<string, PreserveRoomState>
  pageSoft = PAGE_SOFT_ENTRIES
  pageHard = PAGE_HARD_ENTRIES
  maxLoadPages = 8
  tails: Map<string, string>
  journalTails: Map<string, string>
  missingPeek: Map<string, number>
  rollovers: Map<string, Promise<void>>
  net: Transport
  vaultCtx?: VaultContext
  vaultSalt = ''
  vaultToken = ''
  vaultTail?: Promise<void>
  vaultError?: any
  vaultDelegate?: any
  preserveDelegate?: any
  retryDelay = 1000
  draft?: Draft | null
  onVaultToken?: (token: string) => void
  onVaultSalt?: (salt: string) => void

  constructor({
    wasm,
    url,
    store,
    legacy = [],
    registry = null,
    releaseWasm = null,
    delegateWasm = null,
    preserveWasm = null,
    mediaWasm = null,
    discoverWasm = null,
    opts = null,
  }: NativeOptions) {
    this.url = url
    this.releaseWasm = releaseWasm
    this.delegateWasm = delegateWasm
    this.preserveWasm = preserveWasm
    this.mediaWasm = mediaWasm
    this.discoverWasm = discoverWasm
    this.mediaTransport = null
    this.discoverNet = null
    this.registry = registry ? Registry(registry) : null
    const hashes = this.registry ? this.registry.legacy.map((x) => x.hash) : legacy
    const loaded = store?.load?.()
    const doc: any = loaded && typeof loaded === 'object' && !Array.isArray(loaded) ? loaded : {}
    const users: Record<string, User> = {}
    for (const k of Object.keys(doc))
      if (k !== RECONCILE_KEY && k !== GLOBAL_KEY && k !== OUTBOX_KEY && k !== RETENTION_KEY && k !== PRESERVE_KEY)
        users[k] = doc[k]
    this.storage = store ?? null
    this.users = users
    this.reconcile = doc[RECONCILE_KEY]
    this.global = doc[GLOBAL_KEY] && isKey(doc[GLOBAL_KEY].seed) ? { seed: doc[GLOBAL_KEY].seed } : null
    this.listeners = new Set()
    this.cache = new Map()
    this.changes = new Map()
    this.locks = new Map()
    this.gEnsureTask = null
    this.bgTail = Promise.resolve()
    this.delivering = new Map()
    const outboxRecords = doc[OUTBOX_KEY]
    this.outbox = new Map(Array.isArray(outboxRecords) ? outboxRecords.map((r: OutboxRecord) => [r.op_id, r]) : [])
    this.retention =
      doc[RETENTION_KEY] && typeof doc[RETENTION_KEY] === 'object' && !Array.isArray(doc[RETENTION_KEY])
        ? doc[RETENTION_KEY]
        : {}
    this.preserve =
      doc[PRESERVE_KEY] && typeof doc[PRESERVE_KEY] === 'object' && !Array.isArray(doc[PRESERVE_KEY])
        ? doc[PRESERVE_KEY]
        : {}
    this.tails = new Map()
    this.journalTails = new Map()
    this.missingPeek = new Map()
    this.rollovers = new Map()
    this.net = new Transport(
      url,
      wasm,
      (id, update) => {
        if (id) {
          if (!update || !records.applyCachedUpdate(this, id, update)) this.cache.delete(id)
        } else this.cache.clear()
        this.changes.set(id as string, (this.changes.get(id as string) || 0) + 1)
        for (const cb of this.listeners) cb(id)
      },
      hashes,
      {
        ...(opts || {}),
        store: {
          load: () => this.reconcile,
          save: (cp) => {
            this.reconcile = cp
            this.saveStore()
          },
        },
      },
    )
  }

  // Remember/recall the vault token in the node's delegate so a bare URL reopens
  // the identity. Best-effort: a missing delegate or refusal never blocks the app.
  delegate(): any {
    return vault.delegate(this)
  }
  recallVaultToken(): Promise<string> {
    return vault.recallVaultToken(this)
  }
  rememberVaultToken(token: string): Promise<boolean> {
    return vault.rememberVaultToken(this, token)
  }
  forgetVaultToken(): Promise<boolean> {
    return vault.forgetVaultToken(this)
  }
  compat(): { status: 'ok' | 'upgrade-available' | 'upgrade-required' } {
    return this.registry ? compat(this.registry) : { status: 'ok' }
  }
  // Ask the release-registry contract for a newer signed pointer than the one
  // bundled with this build. Best-effort: offline/unpublished keeps the bundled
  // pointer. Returns the (possibly updated) compat() result.
  async refreshRelease(): Promise<{ status: 'ok' | 'upgrade-available' | 'upgrade-required' }> {
    if (this.registry && this.releaseWasm) {
      this.registry = await refreshRegistry({
        url: this.url,
        wasm: this.releaseWasm,
        registry: this.registry,
      })
    }
    return this.compat()
  }
  changed(fn: (id: string | null) => void): () => boolean {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  close(): void {
    this.net.close()
    this.discoverNet?.close()
  }
  call(op: string, p: Record<string, any> = {}): Promise<any> {
    const run = (): Promise<any> => this.dispatch(op, p)
    const key = callLock(op, p)
    if (!key) return Promise.resolve().then(run)
    const prev = this.locks.get(key) || Promise.resolve()
    const task = prev.then(run)
    const tail = task.catch(() => {})
    this.locks.set(key, tail)
    void tail.then(() => {
      if (this.locks.get(key) === tail) this.locks.delete(key)
    })
    return task
  }
  saveStore(): void {
    this.storage?.save?.({
      ...this.users,
      [RECONCILE_KEY]: this.reconcile,
      [OUTBOX_KEY]: [...(this.outbox?.values() || [])],
      [RETENTION_KEY]: this.retention,
      [PRESERVE_KEY]: this.preserve,
      ...(this.global ? { [GLOBAL_KEY]: this.global } : {}),
    })
  }
  // Wake local listeners (SSE / native wake) after a background write lands.
  notifyLocal(): void {
    for (const cb of this.listeners) cb(null)
  }
  persist(): void {
    this.saveStore()
    if (this.vaultCtx) this.vaultSave()
  }
  vaultKeys(pass: string, salt: string) {
    return vault.vaultKeys(this, pass, salt)
  }
  vaultContext(pass: string, salt: string) {
    return vault.vaultContext(this, pass, salt)
  }
  vaultRow(ctx: VaultContext) {
    return vault.vaultRow(this, ctx)
  }
  loadVault(ctx: VaultContext) {
    return vault.loadVault(this, ctx)
  }
  openVault(pass: string, salt: string) {
    return vault.openVault(this, pass, salt)
  }
  createVault(pass: string, salt?: string) {
    return vault.createVault(this, pass, salt)
  }
  openAutoVault(token: string) {
    return vault.openAutoVault(this, token)
  }
  createAutoVault(token?: string) {
    return vault.createAutoVault(this, token)
  }
  createVaultContext(ctx: VaultContext) {
    return vault.createVaultContext(this, ctx)
  }
  vaultSave() {
    return vault.vaultSave(this)
  }
  rooms() {
    return community.rooms(this)
  }
  read(s: Scope, force = false) {
    return records.read(this, s, force)
  }
  update(s: Scope, d: any) {
    return records.update(this, s, d)
  }
  freshPolicy(rootDoc: any, doc: any) {
    return records.freshPolicy(this, rootDoc, doc)
  }
  policyScope(s: Scope) {
    return records.policyScope(this, s)
  }
  key(u: User, s: Scope, p: Policy) {
    return records.key(this, u, s, p)
  }
  openData(u: User, s: Scope, p: Policy, data: string, who: string, id: string, op: string, t: number, rev: number) {
    return records.openData(this, u, s, p, data, who, id, op, t, rev)
  }
  decode(u: User, s: Scope, p: Policy, r: Row) {
    return records.decode(this, u, s, p, r)
  }
  sealData(u: User, s: Scope, p: Policy, op: string, id: string, obj: any, opts: any = {}) {
    return records.sealData(this, u, s, p, op, id, obj, opts)
  }
  encode(u: User, s: Scope, p: Policy, op: string, id: string, obj: any, opts: any = {}) {
    return records.encode(this, u, s, p, op, id, obj, opts)
  }
  encodeOp(u: User, s: Scope, p: Policy, op: string, id: string, obj: any, opts: any = {}) {
    return records.encodeOp(this, u, s, p, op, id, obj, opts)
  }
  putEntry(u: User, s: Scope, op: string, obj: any, id?: string, opts: any = {}) {
    return records.putEntry(this, u, s, op, obj, id, opts)
  }
  headScope(room: string, channel: string) {
    return paging.headScope(this, room, channel)
  }
  discoverTail(verify: (p: string) => Promise<any>, hint: unknown) {
    return paging.discoverTail(this, verify, hint)
  }
  pageScope(room: string, channel: string, page: string) {
    return paging.pageScope(this, room, channel, page)
  }
  atSoft(doc: Doc) {
    return paging.atSoft(this, doc)
  }
  atHard(doc: Doc) {
    return paging.atHard(this, doc)
  }
  peekDoc(s: Scope) {
    return paging.peekDoc(this, s)
  }
  snapshotPeek(s: Scope) {
    return paging.snapshotPeek(this, s)
  }
  headFromDoc(u: User, s: Scope, d: Doc | null, channel: string) {
    return paging.headFromDoc(this, u, s, d, channel)
  }
  readHead(room: string, u: User, channel: string, d?: Doc | null) {
    return paging.readHead(this, room, u, channel, d)
  }
  putHead(room: string, u: User, channel: string, tail: string) {
    return paging.putHead(this, room, u, channel, tail)
  }
  journalHeadFromDoc(u: User, s: Scope, d: Doc | null, channel: string) {
    return paging.journalHeadFromDoc(this, u, s, d, channel)
  }
  readJournalHead(room: string, u: User, channel: string, d?: Doc | null) {
    return paging.readJournalHead(this, room, u, channel, d)
  }
  putJournalHead(room: string, u: User, channel: string, tail: string) {
    return paging.putJournalHead(this, room, u, channel, tail)
  }
  rosterKeys(room: string, space: Space) {
    return paging.rosterKeys(this, room, space)
  }
  ensureV3Page(room: string, u: User, space: Space, channel: string, page: string) {
    return paging.ensureV3Page(this, room, u, space, channel, page)
  }
  enablePaged(room: string, u: User, space: Space, channel: string) {
    return paging.enablePaged(this, room, u, space, channel)
  }
  chatWriteTarget(u: User, room: string, space: Space, channel: string) {
    return paging.chatWriteTarget(this, u, room, space, channel)
  }
  pagedWriteTarget(u: User, room: string, space: Space, channel: string) {
    return paging.pagedWriteTarget(this, u, room, space, channel)
  }
  autoProvision(room: string, u: User, space: Space, soft: { channel: string }[]) {
    return paging.autoProvision(this, room, u, space, soft)
  }
  journalScope(room: string, channel: string, segment: string) {
    return paging.journalScope(this, room, channel, segment)
  }
  ensureJournalSegment(room: string, u: User, space: Space, channel: string, segment: string) {
    return paging.ensureJournalSegment(this, room, u, space, channel, segment)
  }
  provisionChannelJournal(room: string, u: User, space: Space, channel: string) {
    return paging.provisionChannelJournal(this, room, u, space, channel)
  }
  journalWriteTarget(room: string, u: User, space: Space, channel: string) {
    return paging.journalWriteTarget(this, room, u, space, channel)
  }
  outboxPut(rec: OutboxRecord) {
    return outbox.outboxPut(this, rec)
  }
  outboxList(room?: string) {
    return outbox.outboxList(this, room)
  }
  journalRecord(
    room: string,
    u: User,
    space: Space,
    channel: string,
    kind: string,
    pageOp: string,
    logicalId: string,
    payload: any,
    opts: any = {},
  ) {
    return outbox.journalRecord(this, room, u, space, channel, kind, pageOp, logicalId, payload, opts)
  }
  deliverRecord(rec: OutboxRecord, u: User, space: Space, opts: any = {}) {
    return outbox.deliverRecord(this, rec, u, space, opts)
  }
  scheduleDelivery(rec: OutboxRecord, u: User, space: Space, opts: any = {}) {
    return outbox.scheduleDelivery(this, rec, u, space, opts)
  }
  retryOutbox(room: string) {
    return outbox.retryOutbox(this, room)
  }
  retentionBackend() {
    return retentionOps.retentionBackend(this)
  }
  publicManifest(m: any) {
    return retentionOps.publicManifest(m)
  }
  inventoryScopes(room: string, u: User) {
    return retentionOps.inventoryScopes(this, room, u)
  }
  retentionManifest(room: string, u: User, replication = 2) {
    return retentionOps.retentionManifest(this, room, u, replication)
  }
  retentionVerify(room: string, u: User, providers = 1) {
    return retentionOps.retentionVerify(this, room, u, providers)
  }
  retentionRepair(room: string, u: User) {
    return retentionOps.retentionRepair(this, room, u)
  }
  loadHistory(room: string, u: User, p: any = {}) {
    return retentionOps.loadHistory(this, room, u, p)
  }
  preserveStatus(room: string, u?: User) {
    return retentionOps.preserveStatus(this, room, u)
  }
  preserveEnable(room: string, u: User, channels?: unknown) {
    return retentionOps.preserveEnable(this, room, u, channels)
  }
  preserveDisable(room: string, u?: User) {
    return retentionOps.preserveDisable(this, room, u)
  }
  preserveRefresh(room: string, u: User) {
    return retentionOps.preserveRefresh(this, room, u)
  }
  makePolicy(u: User, s: Scope, space: Space, members: string[], d?: Doc | null) {
    return community.makePolicy(this, u, s, space, members, d)
  }
  init(u: User, s: Scope, space: Space, members: string[]) {
    return community.init(this, u, s, space, members)
  }
  retrying<T>(fn: () => Promise<T>): Promise<T> {
    return community.retrying(this, fn)
  }
  create(p: any) {
    return community.create(this, p)
  }
  layout(room: string, u: User) {
    return community.layout(this, room, u)
  }
  saveLayout(room: string, u: User, space: Space, rotate = false) {
    return community.saveLayout(this, room, u, space, rotate)
  }
  invite(room: string, u: User) {
    return community.invite(this, room, u)
  }
  accept(p: any) {
    return community.accept(this, p)
  }
  snapshot(room: string, u: User) {
    return snapshotOps.snapshot(this, room, u)
  }
  globalKey() {
    return globalOps.globalKey(this)
  }
  linkFor(room: string, memberKey: string) {
    return globalOps.linkFor(this, room, memberKey)
  }
  readAbsent(s: Scope, force = false) {
    return records.readAbsent(this, s, force)
  }
  mailboxPeek(s: Scope, timeoutMs = 0) {
    return globalOps.mailboxPeek(this, s, timeoutMs)
  }
  roomMemberMap(room: string, u: User, doc: Doc | null) {
    return globalOps.roomMemberMap(this, room, u, doc)
  }
  findSharedRoom(to: string) {
    return globalOps.findSharedRoom(this, to)
  }
  ensureRoomLink(room: string, u: User) {
    return globalOps.ensureRoomLink(this, room, u)
  }
  gEnsure(nick?: string) {
    return globalOps.gEnsure(this, nick)
  }
  gMail(seed: string, targetOwner: string, s: Scope, doc: Doc, id: string, obj: any, t?: number) {
    return globalOps.gMail(this, seed, targetOwner, s, doc, id, obj, t)
  }
  gDecodeMailbox(seed: string, owner: string, doc: Doc | null) {
    return globalOps.gDecodeMailbox(this, seed, owner, doc)
  }
  gInit(p: any = {}) {
    return globalOps.gInit(this, p)
  }
  gProfile(p: any = {}) {
    return globalOps.gProfile(this, p)
  }
  gLookup(p: any = {}) {
    return globalOps.gLookup(this, p)
  }
  gContact(p: any = {}) {
    return globalOps.gContact(this, p)
  }
  gSend(p: any = {}) {
    return globalOps.gSend(this, p)
  }
  gSnapshot() {
    return globalSnapshot.gSnapshot(this)
  }
  gReadState() {
    return readOps.gReadState(this)
  }
  gMarkRead(p: any = {}) {
    return readOps.gMarkRead(this, p)
  }
  gPresence(p: any = {}) {
    return presenceOps.gPresence(this, p)
  }
  mediaClient() {
    return mediaOps.mediaClient(this)
  }
  _wireRef(r: any) {
    return mediaOps._wireRef(this, r)
  }
  mediaPut(p: any = {}) {
    return mediaOps.mediaPut(this, p)
  }
  mediaGet(p: any = {}) {
    return mediaOps.mediaGet(this, p)
  }
  discoverTransport() {
    return discoverOps.discoverTransport(this)
  }
  discoverReadDoc(fresh = true) {
    return discoverOps.discoverReadDoc(this, fresh)
  }
  discoverWriteEntries(wrap: any) {
    return discoverOps.discoverWriteEntries(this, wrap)
  }
  syncDiscover(room: string, u: User, space: Space) {
    return discoverOps.syncDiscover(this, room, u, space)
  }
  discoverList() {
    return discoverOps.discoverList(this)
  }
  discoverInfo(p: any) {
    return discoverOps.discoverInfo(this, p)
  }
  discoverSet(p: any) {
    return discoverOps.discoverSet(this, p)
  }
  joinPublic(p: any) {
    return discoverOps.joinPublic(this, p)
  }
  joinNick() {
    return discoverOps.joinNick(this)
  }
  dispatch(op: string, p: any) {
    return dispatchOps.dispatch(this, op, p)
  }
}
