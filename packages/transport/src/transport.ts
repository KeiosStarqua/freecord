// Low-level Freenet contract transport over the node WebSocket API. One
// Transport instance owns one wasm generation, its legacy generations, live
// subscriptions and legacy reconcile checkpoints.
import { RelatedContractsT, ClientRequestT, ClientRequestType } from '@freenetorg/freenet-stdlib/client-request'
import * as F from '@freenetorg/freenet-stdlib'
import { ContractCodeT } from '@freenetorg/freenet-stdlib/common'
import { blake3 } from '@noble/hashes/blake3.js'
import { enc, dec } from '@freecord/crypto/codec'
import { physical, logicalId } from './resolver.ts'
import { clampCheckpoints, restoreCheckpoints, reconcilePlan } from './reconcile.ts'
import { NOT_FOUND, TRANSIENT } from './helpers.ts'
import type { Doc, ReconcileCheckpoints, Scope } from './types.ts'
export { enc, dec, reconcilePlan }

const eq = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i])
const noop = (): void => {}
const ABSENT_MS = 30000
const scopeLabel = (s: unknown): string =>
  Array.isArray(s) ? `${s[2] ?? '?'}${s[3] && s[3] !== 'main' ? ':' + s[3] : ''}` : '?'
// Prefix network failures with the contract action/scope and keep the original
// error as `cause` so timeout reports say which read/write hung.
const withScope = (action: string, scope: unknown, e: any): Error => {
  const msg = e?.message || String(e)
  const pref = `${action} ${scopeLabel(scope)}`
  if (msg.startsWith(pref + ':')) return e
  return new Error(`${pref}: ${msg}`, { cause: e })
}
const RECONCILE_MS = 30000
const hex = (h: string | Uint8Array): Uint8Array =>
  typeof h === 'string' ? Uint8Array.from(h.match(/../g) || [], (b) => parseInt(b, 16)) : h
const hexStr = (h: Uint8Array): string => Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('')
// The node's UpdateNotification carries the applied state/delta; pass those
// bytes on so the native cache can merge them instead of refetching state.
const updateBytes = (notification: any): Uint8Array | null => {
  const data = notification?.update?.updateData
  if (!data || typeof data !== 'object') return null
  const raw = Array.isArray(data.state) && data.state.length ? data.state : Array.isArray(data.delta) ? data.delta : null
  return raw && raw.length ? Uint8Array.from(raw) : null
}

export interface CheckpointStore {
  load?: () => unknown
  save?: (value: unknown) => void
}

export interface TransportOptions {
  store?: CheckpointStore | null
  reconcileInterval?: number
  reconciled?: (id: string, result: { applied: number; skipped: number }) => void
}

export interface ReconcileResult {
  applied: number
  skipped: number
}

// Contract keys embed the wasm hash, so a new wasm means new keys. `legacy` lists
// earlier wasm hashes (newest first); a scope missing under the current wasm is
// copied from the first legacy key that still has it, then later legacy writes are
// reconciled into the current key (see reconcile below and contracts.json).
export class Transport {
  url: string
  wasm: Uint8Array
  hash: Uint8Array
  notify: (id: string | null, update?: Uint8Array | null) => void
  live: Set<string> = new Set()
  legacy: Uint8Array[]
  moving: Map<string, Promise<boolean>> = new Map()
  absent: Map<string, number> = new Map()
  reconciled?: (id: string, result: { applied: number; skipped: number }) => void
  migrated?: (id: string) => void
  reconcileInterval: number
  cpStore: CheckpointStore | null
  checkpoints: ReconcileCheckpoints
  reconciling: Map<string, Promise<ReconcileResult>> = new Map()
  reconcileQueue: Promise<void> = Promise.resolve()
  reconcilePending = 0
  writes: Map<string, Promise<void>> = new Map()
  client: any = null
  ready: Promise<any> | null = null
  session: any = null
  delegateDone: ((err?: Error | null, res?: any) => void) | null = null
  closed = false
  lastError: any = null

  constructor(
    url: string,
    wasm: Uint8Array,
    notify: (id: string | null, update?: Uint8Array | null) => void = noop,
    legacy: (string | Uint8Array)[] = [],
    opts: TransportOptions = {},
  ) {
    this.url = url
    this.wasm = wasm
    this.hash = blake3(wasm)
    this.notify = notify
    this.legacy = legacy
      .map(hex)
      .filter((h) => h.length === 32 && !eq(h, this.hash))
    this.reconciled = opts.reconciled || noop
    this.reconcileInterval = opts.reconcileInterval || RECONCILE_MS
    this.cpStore = opts.store || null
    this.checkpoints = this.loadCheckpoints()
  }

  loadCheckpoints(): ReconcileCheckpoints {
    if (!this.cpStore?.load) return {}
    let raw
    try {
      raw = this.cpStore.load()
    } catch {
      return {}
    }
    return restoreCheckpoints(raw, hexStr(this.hash))
  }

  // Shape of the persisted record; also caps the number of scopes so an old
  // profile never grows the checkpoint store without bound (oldest .last lost).
  checkpointRecord(): { current: string; scopes: Record<string, unknown> } {
    return { current: hexStr(this.hash), scopes: clampCheckpoints(this.checkpoints) }
  }

  cpSave(): void {
    if (this.cpStore?.save)
      try {
        this.cpStore.save(this.checkpointRecord())
      } catch {}
  }

  describe(scope: Scope, hash: Uint8Array = this.hash): { params: Uint8Array; key: any; id: string } {
    const { params, key, address } = physical(scope, hash)
    return { params, key, id: address }
  }

  async open(): Promise<any> {
    if (!this.ready)
      this.ready = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.close()
          reject(Error('Freenet connection timeout'))
        }, 9000)
        this.client = new F.FreenetWsApi(
          new URL(this.url),
          {
            onContractPut: noop,
            onContractGet: noop,
            onContractUpdate: noop,
            onDelegateResponse: (r: any) => this.delegateDone?.(null, r),
            onContractNotFound: noop,
            onContractUpdateNotification: (r: any) => this.notify(r.key.encode(), updateBytes(r)),
            onErr: (err: any) => {
              this.lastError = err.cause
              if (/delegate/i.test(err.cause)) this.delegateDone?.(Error(err.cause))
            },
            onOpen: () => {
              clearTimeout(timer)
              resolve(this.client)
            },
            onClose: () => {
              clearTimeout(timer)
              this.ready = null
              this.session = null
              this.live.clear()
              this.delegateDone?.(Error('Freenet disconnected'))
              reject(Error('Freenet disconnected'))
              if (!this.closed) this.notify(null)
            },
          },
          '',
        )
      })
    await this.ready
    return this.client
  }

  // One in-flight delegate request at a time (the caller serialises); the
  // reply or the first host error ends it, otherwise it times out.
  async delegateRequest(request: unknown, timeout = 8000): Promise<any> {
    const c = await this.open()
    this.session = this.session || {}
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => done(Error('Vault delegate timeout')), timeout)
      const done = (err?: Error | null, res?: any): void => {
        clearTimeout(timer)
        this.delegateDone = null
        err ? reject(err) : resolve(res)
      }
      this.delegateDone = done
      try {
        c.sendRequest(new ClientRequestT(ClientRequestType.DelegateRequest, request as any))
      } catch (e) {
        done(e as Error)
      }
    })
  }

  create(scope: Scope, doc: unknown): Promise<string> {
    return this.put(scope, enc(doc))
  }

  async put(scope: Scope, state: Uint8Array): Promise<string> {
    try {
      const c = await this.open()
      const { key, params, id } = this.describe(scope)
      const code = new ContractCodeT(Array.from(this.wasm), Array.from(this.hash))
      const contract = new F.WasmContractV1(code, Array.from(params), key)
      const container = new F.ContractContainer(F.ContractType.WasmContractV1, contract)
      const r = await c.put(new F.PutRequest(container, Array.from(state), new RelatedContractsT([]), true))
      if (r.key.encode() !== id) throw Error('Unexpected Freenet instance key')
      await c.subscribe(new F.SubscribeRequest(key, []))
      this.live.add(id)
      this.absent.delete(id)
      return id
    } catch (e) {
      throw withScope('create', scope, e)
    }
  }

  async fetch(scope: Scope, hash?: Uint8Array): Promise<Uint8Array> {
    try {
      const c = await this.open()
      const { key, id } = this.describe(scope, hash)
      const out = await c.get(new F.GetRequest(key, false, false))
      // Subscribe after the first successful Get: reading a missing contract
      // must fail fast instead of waiting on a subscribe probe, and live
      // updates start from the next change (polls cover the tiny race).
      if (!hash && !this.live.has(id)) {
        await c.subscribe(new F.SubscribeRequest(key, []))
        this.live.add(id)
      }
      return out.state
    } catch (e) {
      throw withScope('read', scope, e)
    }
  }

  async peek(scope: Scope): Promise<Uint8Array | null> {
    try {
      const c = await this.open()
      const { key } = this.describe(scope)
      const out = await c.get(new F.GetRequest(key, false, false))
      return out.state
    } catch (e: any) {
      if (NOT_FOUND.test(e?.message || '')) return null
      throw withScope('check', scope, e)
    }
  }

  // Read historical pages without subscribing: keeps the live subscription set
  // bounded while lazy history loading fetches older contracts on demand.
  async peekText(scope: Scope): Promise<Doc | null> {
    const bytes = await this.peek(scope)
    return bytes ? dec(bytes) : null
  }

  async read(scope: Scope): Promise<Doc> {
    let doc: Doc
    try {
      doc = dec(await this.fetch(scope))
    } catch (e: any) {
      if (!NOT_FOUND.test(e?.message) || !(await this.migrate(scope))) throw e
      doc = dec(await this.fetch(scope))
    }
    this.kickReconcile(scope, doc)
    return doc
  }

  // Probing a legacy generation that does not exist costs ~5–30s on a real peer,
  // so reconcile runs in the background one scope at a time and never blocks a
  // read; an applied legacy row invalidates caches via notify.
  kickReconcile(scope: Scope, current?: Doc): void {
    if (!this.legacy.length) return
    const { id } = this.describe(scope)
    this.reconcilePending++
    const run = async (): Promise<void> => {
      try {
        if ((await this.reconcile(scope, current)).applied) this.notify(id)
      } catch {}
      finally {
        this.reconcilePending--
      }
    }
    this.reconcileQueue = this.reconcileQueue.then(run, run)
  }

  async flush(): Promise<void> {
    while (this.reconcilePending || this.reconciling.size) {
      await this.reconcileQueue
      await Promise.all([...this.reconciling.values()])
    }
  }

  // Copy a scope's state from the newest legacy contract that has it. Only a
  // definite "not found" moves on; timeouts and disconnects propagate so a flaky
  // peer never triggers a copy of stale state.
  migrate(scope: Scope): Promise<boolean> {
    const { id } = this.describe(scope)
    if (Date.now() - (this.absent.get(id) || 0) < ABSENT_MS) return Promise.resolve(false)
    if (!this.moving.has(id))
      this.moving.set(
        id,
        this.copyLegacy(scope, id).finally(() => this.moving.delete(id)),
      )
    return this.moving.get(id)!
  }

  async copyLegacy(scope: Scope, id: string): Promise<boolean> {
    // Probe all generations at once and migrate as soon as the first one
    // answers: a missing legacy key can hang for 5–30s on a real peer, and
    // waiting for every probe delayed even scopes found in a newer generation.
    // Background reconcile still merges any later/older rows into current.
    const probes = this.legacy.map((hash) => this.fetch(scope, hash))
    for (const p of probes) p.catch(() => {})
    try {
      const state = await Promise.any(probes)
      await this.put(scope, state)
      this.migrated?.(id)
      return true
    } catch (e: any) {
      const errors: any[] = Array.isArray(e?.errors) ? e.errors : [e]
      if (errors.every((x) => NOT_FOUND.test(x?.message || ''))) {
        this.absent.set(id, Date.now())
        return false
      }
      throw errors.find((x) => !NOT_FOUND.test(x?.message || '')) || errors[0]
    }
  }

  // Reconcile legacy generations into the current key. Runs at most once per
  // scope per `reconcileInterval` (the first read/update of a scope is always
  // allowed). Rejected rows are skipped and counted; timeouts/disconnects throw
  // and leave the per-generation checkpoint undone so the next pass retries.
  reconcile(scope: Scope, current?: Doc): Promise<ReconcileResult> {
    if (!this.legacy.length) return Promise.resolve({ applied: 0, skipped: 0 })
    const { id } = this.describe(scope)
    const lid = logicalId(scope)
    const cp = this.checkpoints[lid]
    if (cp && Date.now() - (cp.last || 0) < this.reconcileInterval) return Promise.resolve({ applied: 0, skipped: 0 })
    if (this.reconciling.has(id)) return this.reconciling.get(id)!
    const p = this.doReconcile(scope, id, lid, current).finally(() => this.reconciling.delete(id))
    this.reconciling.set(id, p)
    return p
  }

  async doReconcile(scope: Scope, id: string, lid: string, loaded?: Doc): Promise<ReconcileResult> {
    const cp = this.checkpoints[lid] || (this.checkpoints[lid] = { last: 0, gens: {} })
    cp.last = Date.now()
    this.cpSave()
    let current: Doc
    if (loaded) current = loaded
    else
      try {
        current = dec(await this.fetch(scope))
      } catch (e: any) {
        if (NOT_FOUND.test(e?.message)) return { applied: 0, skipped: 0 }
        throw e
      }
    const rows: any[] = Array.isArray(current.rows) ? current.rows : []
    const pending: { hash: string; g: { done: boolean; lastRowCount: number }; rows: any[]; p: any }[] = []
    // Probe one legacy generation at a time: first load reads every scope, and
    // a missing generation can take 5–30s per request on a real peer. Firing
    // all generations in parallel starves foreground snapshot reads.
    for (const hash of this.legacy) {
      const hs = hexStr(hash)
      const g = cp.gens[hs] || (cp.gens[hs] = { done: false, lastRowCount: 0 })
      if (g.done) continue
      try {
        const state = dec(await this.fetch(scope, hash))
        pending.push({
          hash: hs,
          g,
          rows: Array.isArray(state.rows) ? state.rows : [],
          p: state.p,
        })
      } catch (e: any) {
        if (NOT_FOUND.test(e?.message)) {
          g.done = true
          this.cpSave()
          continue
        }
        throw e
      }
    }
    const plan = reconcilePlan(
      rows,
      pending.map((p) => ({ hash: p.hash, rows: p.rows })),
    )
    let applied = 0
    let skipped = plan.skipped
    const byHash = new Map(pending.map((p) => [p.hash, p]))
    for (const { hash, row } of plan.push) {
      const gen = byHash.get(hash)!
      try {
        await this.push(scope, { p: gen.p, rows: [row] })
        rows.push(row)
        applied++
      } catch (e: any) {
        if (TRANSIENT.test(e?.message || '')) throw e
        skipped++ // rejected by the contract (invalid/ACL/policy) — skip, not fatal
      }
    }
    for (const { g, rows: lr } of pending) {
      g.done = true
      g.lastRowCount = lr.length
    }
    this.cpSave()
    if (applied || skipped) this.reconciled?.(id, { applied, skipped })
    return { applied, skipped }
  }

  async update(scope: Scope, delta: unknown): Promise<void> {
    try {
      await this.push(scope, delta)
    } catch (e: any) {
      if (!NOT_FOUND.test(e?.message) || !(await this.migrate(scope))) throw e
      await this.push(scope, delta)
    }
    this.kickReconcile(scope)
  }

  async push(scope: Scope, delta: unknown): Promise<void> {
    const { key, id } = this.describe(scope)
    // The stdlib resolves pending updates by contract key alone, so two
    // overlapping updates to the same contract would cross-resolve. Serialize
    // per contract key (background delivery can overlap foreground writes).
    const prev = this.writes.get(id) || Promise.resolve()
    let release!: () => void
    const turn = new Promise<void>((resolve) => {
      release = resolve
    })
    this.writes.set(id, turn)
    await prev
    try {
      const c = await this.open()
      await c.update(
        new F.UpdateRequest(
          key,
          new F.UpdateData(
            F.UpdateDataType.DeltaUpdate,
            new F.DeltaUpdate(Array.from(enc(delta))),
          ),
        ),
      )
    } catch (e) {
      throw withScope('write', scope, e)
    } finally {
      release()
      if (this.writes.get(id) === turn) this.writes.delete(id)
    }
  }

  close(): void {
    this.closed = true
    this.client?.ws?.close()
    this.ready = null
  }
}
