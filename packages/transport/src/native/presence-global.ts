import type { Native } from '../native.ts'
import type { Doc, Row, Scope } from '../types.ts'
import { policy, pub, row, scope } from '@freecord/crypto'
import { isKey, now } from '../helpers.ts'
import { markMissingPeek } from './paging.ts'

// Opt-in global friend presence in each user's own `ext` scope (no wasm change).
// One fixed row per owner; expiry is evaluated on read because contracts have
// no timers.
export const PRESENCE_TYPE = 'freecord.presence.v1'
export const PRESENCE_TTL_MS = 95_000
const PRESENCE_PEEK_TIMEOUT_MS = 1500
const PRESENCE_CONCURRENCY = 6

export type PresenceStatus = 'Online' | 'Invisible'

export interface GlobalPresence {
  status: PresenceStatus
  at: number
  online: boolean
}

export function presenceScope(owner: string): Scope {
  return scope(owner, 'ext')
}

export function parsePresence(
  owner: string,
  doc: Doc | null | undefined,
  nowMs = Date.now(),
): GlobalPresence | null {
  let best: Row | undefined
  for (const r of doc?.rows || []) {
    if (r.who !== owner || r.id !== 'presence' || r.op !== 'set') continue
    if (!best || r.rev > best.rev || (r.rev === best.rev && r.sig > best.sig)) best = r
  }
  if (!best) return null
  let env: any
  try {
    env = JSON.parse(best.data)
  } catch {
    return null
  }
  if (!env || typeof env !== 'object' || env.t !== PRESENCE_TYPE || env.s !== 1) return null
  const p = env.p
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null
  if (p.status !== 'Online' && p.status !== 'Invisible') return null
  if (!Number.isSafeInteger(p.at) || p.at <= 0 || p.at > 8_640_000_000_000_000) return null
  const online = p.status === 'Online' && Math.abs(nowMs - p.at) < PRESENCE_TTL_MS
  return { status: p.status, at: p.at, online }
}

export async function gPresence(host: Native, p: any = {}): Promise<{ at: number; status: PresenceStatus }> {
  const seed = host.globalKey(),
    owner = pub(seed)
  await host.gEnsure()
  const status: PresenceStatus = p.status === 'Invisible' ? 'Invisible' : 'Online'
  const s = presenceScope(owner),
    t = now(),
    data = JSON.stringify({ t: PRESENCE_TYPE, s: 1, p: { at: t, status } })
  // Current-generation peek only: creating presence must not wait on legacy probes.
  const doc = await host.mailboxPeek(s)
  if (!doc) {
    const pol = policy(seed, s, { write: [] })
    const entry = row({ seed }, s, pol, 'set', 'presence', data, t, t)
    const next = { p: pol, rows: [entry] }
    await host.net.create(s, next)
    host.cache.set(host.net.describe(s).id, { doc: next, time: now(), kind: s[2] })
    return { at: t, status }
  }
  const prior = doc.rows.find((r) => r.who === owner && r.id === 'presence')
  const rev = prior ? Math.max(t, prior.rev + 1) : t
  const entry = row({ seed }, s, doc.p, 'set', 'presence', data, t, rev)
  await host.update(s, { p: doc.p, rows: [entry] })
  return { at: t, status }
}

async function presenceOnline(host: Native, peer: string): Promise<boolean> {
  const s = presenceScope(peer),
    key = s.join('/'),
    t = Date.now()
  if ((host.missingPeek.get(key) || 0) > t) return false
  let doc: Doc | null = null
  try {
    doc = await host.mailboxPeek(s, PRESENCE_PEEK_TIMEOUT_MS)
  } catch {
    markMissingPeek(host, key, t)
    return false
  }
  if (!doc) {
    markMissingPeek(host, key, t)
    return false
  }
  return parsePresence(peer, doc, Date.now())?.online === true
}

export async function presenceMap(host: Native, peers: string[]): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>()
  const list = [...new Set(peers.filter(isKey))]
  let i = 0
  const worker = async (): Promise<void> => {
    while (i < list.length) {
      const peer = list[i++]!
      out.set(peer, await presenceOnline(host, peer))
    }
  }
  await Promise.all(Array.from({ length: Math.min(PRESENCE_CONCURRENCY, list.length) }, worker))
  return out
}
