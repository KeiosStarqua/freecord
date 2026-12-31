// Retention manifest operations and paged history loading on top of the
// inventory of legacy plus deterministic v3 scopes.
import { policy, pub, row, scope } from '@freecord/crypto'
import { allScopes, channelKinds, check, isKey, mainKinds, NOT_FOUND, now, paged, sorted } from '../helpers.ts'
import { parsePage } from '../pagination.ts'
import { snapshotManifest, verifyManifest, repairManifest } from '../retention.ts'
import { PreserveDelegate } from '../preserve.ts'
import { channelV3Scopes } from './paging.ts'
import type { Native } from '../native.ts'
import type { Doc, PreserveRoomState, Row, Scope, User } from '../types.ts'

export function retentionBackend(host: Native) {
  return {
    get: async (scope: any) => {
      try {
        const b = await host.net.peek(scope)
        return b ? new Uint8Array(b) : null
      } catch (e: any) {
        if (NOT_FOUND.test(e?.message || '')) return null
        throw e
      }
    },
    put: async (scope: any, bytes: Uint8Array) => {
      await host.net.put(scope, bytes)
    },
  }
}

export function publicManifest(m: any) {
  return { ...m, items: m.items.map(({ state_b64, ...x }: any) => x) }
}

export async function inventoryScopes(host: Native, room: string, u: User): Promise<Scope[]> {
  const layout = await host.layout(room, u)
  const scopes = [...allScopes(room, layout)]
  for (const c of layout.channels) {
    scopes.push(...(await channelV3Scopes(host, room, u, c.id, !!c.paged)))
  }
  return scopes
}

export async function retentionManifest(host: Native, room: string, u: User, replication = 2) {
  const scopes = await host.inventoryScopes(room, u)
  const manifest = await snapshotManifest(host.retentionBackend(), room, scopes, replication)
  host.retention[room] = manifest
  host.saveStore()
  return host.publicManifest(manifest)
}

export async function retentionVerify(host: Native, room: string, u: User, providers = 1) {
  const manifest = host.retention[room]
  check(manifest, 'Create a retention manifest first')
  const summary = await verifyManifest(host.retentionBackend(), manifest, providers)
  host.saveStore()
  return { summary, items: host.publicManifest(manifest).items }
}

export async function retentionRepair(host: Native, room: string, u: User) {
  const manifest = host.retention[room]
  check(manifest, 'Create a retention manifest first')
  const result = await repairManifest(host.retentionBackend(), manifest)
  host.saveStore()
  return result
}

const uniqueScopes = (scopes: Scope[]): Scope[] => {
  const seen = new Set<string>()
  const out: Scope[] = []
  for (const s of scopes) {
    const k = s.join(':')
    if (seen.has(k)) continue
    seen.add(k)
    out.push(s)
  }
  return out
}

// Selected preservation scopes: no channels/empty means every channel; an
// explicit list always keeps main scopes plus the named channels' legacy,
// existing pages and v3 page/journal scopes (unknown ids are ignored unless
// none of the requested channels exists).
export async function preserveScopes(
  host: Native,
  room: string,
  u: User,
  channels?: unknown,
): Promise<{ scopes: Scope[]; channels: string[] | null }> {
  if (channels !== undefined && channels !== null && !Array.isArray(channels)) check(false, 'Invalid channels')
  if (channels === undefined || channels === null || channels.length === 0)
    return { scopes: uniqueScopes(await inventoryScopes(host, room, u)), channels: null }
  check(channels.every((x) => typeof x === 'string'), 'Invalid channel')
  const layout = await host.layout(room, u)
  const wanted = new Set(channels as string[])
  const picked = layout.channels.filter((c) => wanted.has(c.id))
  check(picked.length > 0, 'Unknown channel')
  const scopes: Scope[] = mainKinds.map((k) => scope(room, k))
  for (const c of picked) {
    scopes.push(...channelKinds(c).map((k) => scope(room, k, c.id)))
    for (const page of c.pages || []) scopes.push(...paged.map((k) => scope(room, k, page)))
    scopes.push(...(await channelV3Scopes(host, room, u, c.id, !!c.paged)))
  }
  return { scopes: uniqueScopes(scopes), channels: picked.map((c) => c.id) }
}

const MAX_DELEGATE_SCOPES = 256

// The website container keeps no local store across reloads, so the opt-in
// lives in the identity's owner-only `ext` scope as one signed record per room.
// Backup manifests stay session-local because they can be large.
const PRESERVE_TYPE = 'freecord.preserve.v1'
const PRESERVE_PAYLOAD_MAX = 4096

function preserveRowId(room: string): string {
  return 'preserve-' + room
}

function parsePreserveRow(owner: string, room: string, r: Row): PreserveRoomState | null {
  if (r.who !== owner || r.id !== preserveRowId(room) || r.op !== 'set') return null
  try {
    const env = JSON.parse(r.data)
    if (!env || env.t !== PRESERVE_TYPE || env.s !== 1) return null
    const p = env.p
    if (!p || typeof p !== 'object' || typeof p.enabled !== 'boolean') return null
    const channels =
      p.channels === null
        ? null
        : Array.isArray(p.channels) && p.channels.every((x: unknown) => typeof x === 'string')
          ? [...p.channels]
          : null
    const updated_at = Number.isSafeInteger(p.updated_at) && p.updated_at > 0 ? p.updated_at : null
    const lc = p.last_check
    const last_check =
      lc && typeof lc === 'object' && !Array.isArray(lc) && Number.isSafeInteger(lc.at) && lc.at > 0 ? lc : null
    return { enabled: p.enabled, channels, updated_at, last_check }
  } catch {
    return null
  }
}

async function readPreserveRecords(host: Native): Promise<Record<string, PreserveRoomState>> {
  const seed = host.vaultCtx?.seed ?? host.global?.seed
  if (!seed) return {}
  const owner = pub(seed)
  let doc: Doc | null = null
  try {
    doc = await host.mailboxPeek(scope(owner, 'ext'))
  } catch {
    return {}
  }
  const out: Record<string, PreserveRoomState> = {}
  for (const r of doc?.rows || []) {
    if (r.who !== owner || r.op !== 'set' || !r.id.startsWith('preserve-')) continue
    const room = r.id.slice('preserve-'.length)
    if (!isKey(room)) continue
    const st = parsePreserveRow(owner, room, r)
    if (st?.enabled) out[room] = st
  }
  return out
}

async function hydratePreserve(host: Native): Promise<void> {
  const records = await readPreserveRecords(host)
  for (const [r, st] of Object.entries(records)) {
    if (host.users?.[r] && !host.preserve?.[r]) host.preserve[r] = st
  }
}

async function writePreserveRecord(host: Native, room: string, st: PreserveRoomState): Promise<void> {
  const seed = host.globalKey(), owner = pub(seed), s = scope(owner, 'ext'), t = now()
  let doc: Doc | null = null
  try {
    doc = await host.mailboxPeek(s)
  } catch {}
  if (!doc?.p || !Array.isArray(doc.rows)) doc = null
  const pol = doc?.p ?? policy(seed, s, { write: [] })
  let p: any = { enabled: !!st.enabled, channels: st.channels, updated_at: st.updated_at, last_check: st.last_check }
  let data = JSON.stringify({ t: PRESERVE_TYPE, s: 1, p })
  if (data.length > PRESERVE_PAYLOAD_MAX) {
    p = { ...p, last_check: null }
    data = JSON.stringify({ t: PRESERVE_TYPE, s: 1, p })
  }
  check(data.length <= PRESERVE_PAYLOAD_MAX, 'Preserve state is too large')
  const id = preserveRowId(room)
  const prior = doc?.rows.find((r) => r.who === owner && r.id === id)
  const rev = prior ? Math.max(t, prior.rev + 1) : t
  const entry = row({ seed }, s, pol, 'set', id, data, t, rev)
  if (!doc) {
    const next = { p: pol, rows: [entry] }
    await host.net.create(s, next)
    host.cache.set(host.net.describe(s).id, { doc: next, time: now(), kind: s[2] })
    return
  }
  await host.update(s, { p: doc.p, rows: [entry] })
}

export function preserveClient(host: Native): PreserveDelegate | null {
  return host.preserveWasm ? (host.preserveDelegate ||= new PreserveDelegate(host.net, host.preserveWasm)) : null
}

async function preserveDelegateState(
  host: Native,
  query: boolean,
): Promise<{ delegate: boolean; delegate_scopes: string[] }> {
  if (!host.preserveWasm) return { delegate: false, delegate_scopes: [] }
  // Do not register the background delegate just because settings were opened.
  if (!query) return { delegate: true, delegate_scopes: [] }
  const client = preserveClient(host)
  if (!client) return { delegate: false, delegate_scopes: [] }
  try {
    return { delegate: true, delegate_scopes: await client.getScopes() }
  } catch {
    return { delegate: false, delegate_scopes: [] }
  }
}

// Best-effort union of enabled rooms' contract ids; the current room's selected
// scopes are authoritative, other enabled rooms are read from their manifests.
async function syncPreserveDelegate(host: Native, current?: { room: string; scopes: Scope[] }): Promise<void> {
  await hydratePreserve(host)
  const ids = new Set<string>()
  for (const [r, st] of Object.entries(host.preserve || {}) as [string, PreserveRoomState][]) {
    if (!st?.enabled) continue
    if (current && current.room === r) {
      for (const s of current.scopes) ids.add(host.net.describe(s).id)
      continue
    }
    const manifest = host.retention?.[r]
    if (manifest) {
      for (const item of manifest?.items || []) {
        if (Array.isArray(item?.scope) && item.scope.length === 4) ids.add(host.net.describe(item.scope as Scope).id)
      }
      continue
    }
    const u = host.users?.[r]
    if (!u) continue
    try {
      const sel = await preserveScopes(host, r, u, st.channels ?? undefined)
      for (const s of sel.scopes) ids.add(host.net.describe(s).id)
    } catch {}
  }
  // shortcut: one delegate set is capped at 256 ids; larger rooms need a chunked protocol.
  const list = sorted([...ids]).slice(0, MAX_DELEGATE_SCOPES)
  const client = preserveClient(host)
  if (!client) return
  try {
    if (list.length) await client.setScopes(list)
    else await client.clear()
  } catch {}
}

export async function preserveStatus(host: Native, room: string, _u?: User) {
  if (!host.preserve?.[room]) await hydratePreserve(host)
  const st = host.preserve?.[room]
  const active = !!st?.enabled
  const anyEnabled = Object.values(host.preserve || {}).some((x: any) => x?.enabled)
  const delegate = await preserveDelegateState(host, active || anyEnabled)
  return {
    room,
    enabled: active,
    channels: active && Array.isArray(st.channels) ? [...st.channels] : null,
    updated_at: active ? st.updated_at ?? null : null,
    delegate: delegate.delegate,
    delegate_scopes: delegate.delegate_scopes,
    last_check: active ? st.last_check ?? null : null,
  }
}

export async function preserveEnable(host: Native, room: string, u: User, channels?: unknown) {
  const sel = await preserveScopes(host, room, u, channels)
  const manifest = await snapshotManifest(host.retentionBackend(), room, sel.scopes, 2)
  const state: PreserveRoomState = {
    enabled: true,
    channels: sel.channels,
    updated_at: Date.now(),
    last_check: null,
  }
  await writePreserveRecord(host, room, state)
  host.retention[room] = manifest
  host.preserve[room] = state
  host.saveStore()
  await syncPreserveDelegate(host, { room, scopes: sel.scopes })
  return preserveStatus(host, room, u)
}

export async function preserveDisable(host: Native, room: string, u?: User) {
  await writePreserveRecord(host, room, { enabled: false, channels: null, updated_at: null, last_check: null })
  delete host.preserve[room]
  delete host.retention[room]
  host.saveStore()
  await syncPreserveDelegate(host)
  return preserveStatus(host, room, u)
}

export async function preserveRefresh(host: Native, room: string, u: User) {
  if (!host.preserve?.[room]) await hydratePreserve(host)
  const st = host.preserve?.[room]
  check(st?.enabled, 'Enable preservation first')
  const manifest = host.retention?.[room]
  check(manifest, 'No preservation backup found. Enable preservation again.')
  const sel = await preserveScopes(host, room, u, st.channels ?? undefined)
  const backend = host.retentionBackend()
  const summary = await verifyManifest(backend, manifest)
  const repaired = await repairManifest(backend, manifest)
  const at = Date.now()
  st.updated_at = at
  st.last_check = {
    at,
    ...summary,
    repaired: repaired.repaired,
    skipped_changed: repaired.skipped_changed,
    failed: repaired.failed,
  }
  await writePreserveRecord(host, room, st)
  host.saveStore()
  await syncPreserveDelegate(host, { room, scopes: sel.scopes })
  const status = await preserveStatus(host, room, u)
  return {
    enabled: status.enabled,
    delegate: status.delegate,
    delegate_scopes: status.delegate_scopes,
    summary,
    repaired: repaired.repaired,
    skipped_changed: repaired.skipped_changed,
    failed: repaired.failed,
    status,
  }
}

export async function loadHistory(host: Native, room: string, u: User, p: any = {}) {
  const layout = await host.layout(room, u)
  const c = layout.channels.find((x) => x.id === p.channel)
  check(c, 'Unknown channel')
  const limit = Math.max(1, Math.min(16, Number(p.limit) || 4))
  let before = p.before_page !== undefined ? parsePage(p.before_page) : null
  check(before !== null, 'Invalid history cursor')
  const pages = []
  let next_before = null
  for (let n = 0n; n < BigInt(limit); n++) {
    if (before <= 0n) break
    const page = (before - 1n).toString()
    const s = host.pageScope(room, c.id, page)
    let doc: any = null
    try {
      doc = await host.peekDoc(s)
    } catch {
      doc = null
    }
    if (doc) {
      const entries = []
      for (const r of doc.rows) {
        let x
        try {
          x = host.decode(u, s, doc.p, r)
        } catch {
          x = undefined
        }
        entries.push({ who: r.who, id: r.id, op: r.op, t: r.t, rev: r.rev, data: x ?? null })
      }
      pages.push({ page, slot: s[3], rows: doc.rows.length, version: doc.p.v, entries })
    }
    before = BigInt(page)
    next_before = page
  }
  return {
    channel: c.id,
    before_page: p.before_page,
    pages,
    next_before,
    has_more: BigInt(next_before || '0') > 0n,
  }
}
