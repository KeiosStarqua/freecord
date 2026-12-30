import type { Native } from '../native.ts'
import type { Doc, Row, Scope } from '../types.ts'
import { policy, pub, row, scope } from '@freecord/crypto'
import { check, isKey, now } from '../helpers.ts'

// User-scoped read markers (`read_state` kind): one row per peer key, so DM
// read state survives container reloads where Web Storage is unavailable.
export function readStateScope(owner: string): Scope {
  return scope(owner, 'read_state')
}

export function parseReadState(owner: string, doc: Doc | null | undefined): Record<string, number> {
  const out: Record<string, number> = {}
  const best = new Map<string, { rev: number; sig: string }>()
  for (const r of doc?.rows || []) {
    if (r.who !== owner || r.op !== 'mark') continue
    let x: any
    try {
      x = JSON.parse(r.data)
    } catch {
      continue
    }
    if (!x || typeof x.channel !== 'string' || x.channel !== r.id || !isKey(x.channel)) continue
    if (!Number.isSafeInteger(x.at) || x.at <= 0) continue
    if (x.at > 8_640_000_000_000_000) continue
    const prev = best.get(r.id)
    if (prev && (prev.rev > r.rev || (prev.rev === r.rev && prev.sig >= r.sig))) continue
    best.set(r.id, { rev: r.rev, sig: r.sig })
    out[r.id] = x.at
  }
  return out
}

export async function gReadState(host: Native): Promise<Record<string, number>> {
  const seed = host.globalKey(), owner = pub(seed)
  const doc = await host.readAbsent(readStateScope(owner))
  return parseReadState(owner, doc)
}

export async function gMarkRead(host: Native, p: any = {}): Promise<{ peer: string; at: number }> {
  const seed = host.globalKey(), owner = pub(seed)
  await host.gEnsure()
  const peer = p.peer
  const at = p.at
  check(isKey(peer), 'Invalid peer')
  check(Number.isSafeInteger(at) && at > 0 && at <= 8_640_000_000_000_000, 'Invalid read timestamp')
  const s = readStateScope(owner)
  const doc = await host.readAbsent(s)
  const t = now()
  if (!doc) {
    const pol = policy(seed, s, { write: [] })
    const data = JSON.stringify({ channel: peer, at })
    const entry = row({ seed }, s, pol, 'mark', peer, data, t, t)
    const next = { p: pol, rows: [entry] }
    await host.net.create(s, next)
    host.cache.set(host.net.describe(s).id, { doc: next, time: now(), kind: s[2] })
    return { peer, at }
  }
  const prior: Row | undefined = doc.rows.find((r) => r.who === owner && r.id === peer)
  const rev = prior ? Math.max(t, prior.rev + 1) : t
  const entry = row({ seed }, s, doc.p, 'mark', peer, JSON.stringify({ channel: peer, at }), t, rev)
  await host.update(s, { p: doc.p, rows: [entry] })
  return { peer, at }
}
