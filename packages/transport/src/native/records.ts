import type { Native } from '../native.ts'
import type { Doc, Policy, Row, Scope, User } from '../types.ts'
import { dec } from '../transport.ts'
import { decrypt, encrypt, opRow, pair, pub, row, scope } from '@freecord/crypto'
import { check, direct, isKey, mid, newId, NOT_FOUND, now } from '../helpers.ts'
import { parseJournalSlot, parsePageSlot } from '../pagination.ts'

// Same merge rule as the WASM contract for non-evicting kinds: newer policy
// wins, rows survive only on the winning policy or its carry list, and the
// same (who,id) keeps the newer current-policy row, then higher rev/signature.
export function mergeDocs(a: any, b: any): Doc | null {
  if (!a?.p || !Array.isArray(a.rows) || !b?.p || !Array.isArray(b.rows)) return null
  const newer = (x: Policy, y: Policy): boolean =>
    x.v !== y.v ? x.v > y.v : String(x.sig) >= String(y.sig)
  const p: Policy = newer(b.p, a.p) ? b.p : a.p
  const carry = new Set<string>(Array.isArray(p.carry) ? p.carry : [])
  const map = new Map<string, Row>()
  const beats = (r: Row, old: Row): boolean => {
    const rc = r.policy === p.sig ? 1 : 0
    const oc = old.policy === p.sig ? 1 : 0
    if (rc !== oc) return rc > oc
    if (r.rev !== old.rev) return r.rev > old.rev
    return String(r.sig) > String(old.sig)
  }
  const consider = (r: Row): void => {
    if (!r || typeof r.who !== 'string' || typeof r.id !== 'string' || typeof r.sig !== 'string') return
    if (r.policy !== p.sig && !carry.has(r.sig)) return
    const k = r.who + '\0' + r.id
    const old = map.get(k)
    if (!old || beats(r, old)) map.set(k, r)
  }
  for (const r of a.rows) consider(r)
  for (const r of b.rows) consider(r)
  const rows = [...map.values()].sort((x, y) =>
    x.who === y.who ? (x.id < y.id ? -1 : x.id > y.id ? 1 : 0) : x.who < y.who ? -1 : 1,
  )
  return { p, rows }
}

// Merge a successful local delta or a node UpdateNotification payload into the
// cached doc instead of forcing a full-state GET. Evicting kinds are left to a
// fresh read because their row cap can drop entries.
export function applyCachedUpdate(host: Native, id: string, bytes: Uint8Array): boolean {
  const cached = host.cache.get(id)
  if (!cached) return true
  if (cached.kind === 'mailbox' || cached.kind === 'group_dm') return false
  let incoming
  try {
    incoming = dec(bytes)
  } catch {
    return false
  }
  const merged = mergeDocs(cached.doc, incoming)
  if (!merged) return false
  host.cache.set(id, { doc: merged, time: now(), kind: cached.kind })
  return true
}

export async function read(host: Native, s: Scope, force = false): Promise<Doc> {
  const { id } = host.net.describe(s), cached = host.cache.get(id)
  if (cached && !force && now() - cached.time < 45000) return cached.doc
  const n = host.changes.get(id), doc = await host.net.read(s)
  if (host.changes.get(id) === n) host.cache.set(id, { doc, time: now(), kind: s[2] })
  return doc
}

export async function update(host: Native, s: Scope, d: { p: Policy; rows: Row[] }): Promise<Doc> {
  const { id } = host.net.describe(s)
  try {
    await host.net.update(s, d)
  } catch (e) {
    host.cache.delete(id)
    throw e
  }
  // Trust the node's accepted UPDATE response (a rejected update throws) and
  // merge locally; verify on the next snapshot/read instead of a GET here.
  const cached = host.cache.get(id)
  const kind = cached?.kind ?? s[2]
  const merged =
    cached && kind !== 'mailbox' && kind !== 'group_dm' ? mergeDocs(cached.doc, d) : null
  if (merged && cached) {
    host.cache.set(id, { doc: merged, time: now(), kind })
    return merged
  }
  host.cache.delete(id)
  return { p: d.p, rows: d.rows }
}

export function freshPolicy(host: Native, rootDoc: any, doc: any): boolean {
  const rp = rootDoc?.p || rootDoc
  if (!rp || !doc || !doc.p) return false
  return doc.p.v >= rp.v && doc.p.epoch >= rp.epoch
}

export function policyScope(host: Native, s: Scope): Scope {
  if (s[2] === 'chat') {
    const p = parsePageSlot(s[3])
    if (p) return scope(s[1], 'chat', p.channelId)
  }
  if (s[2] === 'journal') {
    const j = parseJournalSlot(s[3])
    if (j) return scope(s[1], 'chat', j.channelId)
  }
  return s
}

export function key(host: Native, u: User, s: Scope, p: Policy): string | null | undefined {
  const who = pub(u.seed)
  if (!Object.keys(p.boxes).length) return u.keys![p.epoch]
  const box = p.boxes[who]
  if (!box) return null
  const pairKey = pair(u.seed, s[1], s[1]), ps = host.policyScope(s)
  try {
    return decrypt(pairKey, box, [ps, p.v, who])
  } catch {}
  if (ps.join('/') !== s.join('/'))
    try {
      return decrypt(pairKey, box, [s, p.v, who])
    } catch {}
  return null
}

export function openData(
  host: Native,
  u: User,
  s: Scope,
  p: Policy,
  data: string,
  who: string,
  id: string,
  op: string,
  t: number,
  rev: number,
): any {
  if (s[2] === 'listing') return JSON.parse(data)
  const [version, k, box] = JSON.parse(data), aad = [s, who, id, op, t, rev]
  if (direct.has(s[2])) {
    if (version !== 'pair' || !isKey(k)) return
    const self = pub(u.seed)
    if (k !== self && who !== self) return
    const other = k === self ? who : k
    return { ...decrypt(pair(u.seed, other, s[1]), box, [...aad, k]), to: k }
  }
  if (version === 'plain') return u.public && !Object.keys(p.boxes).length ? box : undefined
  const key = k === p.sig ? host.key(u, s, p) : u.past![k] || u.keys![version]
  if (key) return decrypt(key, box, aad)
}

export function decode(host: Native, u: User, s: Scope, p: Policy, r: Row): any {
  try {
    return host.openData(u, s, p, r.data, r.who, r.id, r.op, r.t, r.rev)
  } catch {
    return undefined
  }
}

export function sealData(
  host: Native,
  u: User,
  s: Scope,
  p: Policy,
  op: string,
  id: string,
  obj: any,
  { to, who = pub(u.seed), t = now(), rev = t }: { to?: string; who?: string; t?: number; rev?: number } = {},
): string {
  const aad = [s, who, id, op, t, rev]
  if (s[2] === 'listing') return JSON.stringify(obj)
  if (to) return JSON.stringify(['pair', to, encrypt(pair(u.seed, to, s[1]), obj, [...aad, to])])
  if (u.public && !Object.keys(p.boxes).length) return JSON.stringify(['plain', p.sig, obj])
  const key = host.key(u, s, p)
  check(key, 'This profile has no decryption key for the channel.')
  return JSON.stringify([p.epoch, p.sig, encrypt(key, obj, aad)])
}

export function encode(
  host: Native,
  u: User,
  s: Scope,
  p: Policy,
  op: string,
  id: string,
  obj: any,
  { to, t = now(), rev = t }: { to?: string; t?: number; rev?: number } = {},
): Row {
  const self = pub(u.seed), data = host.sealData(u, s, p, op, id, obj, { to, who: self, t, rev })
  return row(u, s, p, op, id, data, t, rev)
}

// v3 operation row: encrypted for the target document scope but signed against
// the logical channel stream so it is valid across pages/journal segments.
export function encodeOp(
  host: Native,
  u: User,
  s: Scope,
  p: Policy,
  op: string,
  id: string,
  obj: any,
  { t = now(), rev = t }: { t?: number; rev?: number } = {},
): Row {
  const self = pub(u.seed), data = host.sealData(u, s, p, op, id, obj, { who: self, t, rev })
  const ps = host.policyScope(s)
  return opRow(u, ps, p, op, id, data, t, rev)
}

export async function putEntry(
  host: Native,
  u: User,
  s: Scope,
  op: string,
  obj: any,
  id = newId(),
  opts: { to?: string; t?: number; rev?: number; [key: string]: any } = {},
): Promise<{ message_id: string; purge_token: string }> {
  const d = await host.read(s), who = pub(u.seed)
  const prior = d.rows.find((x) => x.who === who && x.id === id)
  if (prior) opts.rev = Math.max(now(), prior.rev + 1)
  const entry = host.encode(u, s, d.p, op, id, obj, opts)
  await host.update(s, { p: d.p, rows: [entry] })
  return { message_id: mid(entry), purge_token: mid(entry) }
}

export async function readAbsent(host: Native, s: Scope, force = false): Promise<Doc | null> {
  try {
    return await host.read(s, force)
  } catch (e: any) {
    if (NOT_FOUND.test(e?.message || '')) return null
    throw e
  }
}
