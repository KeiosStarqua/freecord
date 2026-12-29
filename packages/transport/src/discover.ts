// Wire helpers for the shared Discover directory contract. State is compact JSON
// `{entries:[Entry...]}`; each Entry is owner-signed, `sig = sign(ownerSeed, ["discover", Body])`
// where Body is the entry WITHOUT `sig`, serialized in a fixed field order. This
// must mirror the Rust contract (`contracts/discover`) and the web UI exactly.
import { sign, verify, pub } from '@freecord/crypto'
import type { Scope } from './types.ts'

export const DISCOVER_SCOPE = ['freecord.discover.v1', 'main'] as unknown as Scope
export const DISCOVER_CATEGORIES = [
  'gaming',
  'music',
  'entertainment',
  'tech',
  'education',
  'student',
  'art',
  'social',
  'sports',
  'other',
]

// 2^53-1: the contract's integer ceiling (same max as its counter).
const MAX_COUNTER = 9_007_199_254_740_991
const bytes = (s: string): number => new TextEncoder().encode(s).length
const isKey = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{43}$/.test(s)
// C0/C1 controls + DEL (matching Rust `char::is_control`); non-ASCII text is allowed.
const hasCtrl = (s: string): boolean => /[\u0000-\u001F\u007F-\u009F]/.test(s)
const TAG = /^[a-z0-9-]+$/
const LANG = /^[a-z]{2,8}$/
const INVITE_REST = /^[A-Za-z0-9_-]+$/

export interface DiscoverEntry {
  v: 1
  owner: string
  updated: number
  name: string
  description: string
  category: string
  tags: string[]
  language: string
  members: number
  open: boolean
  invite: string
  sig?: string
  [key: string]: any
}

// Sanitize + validate one entry into canonical field order; throws on any
// violation. Used both by makeDiscoverEntry (before signing) and by
// validDiscoverEntry (to reconstruct the exact signed body), so they never drift.
export function discoverBody(input: any): DiscoverEntry {
  const x = input || {}
  if (x.v !== undefined && x.v !== 1) throw Error('Unsupported entry version')
  const open = !!x.open
  const name = typeof x.name === 'string' ? x.name.trim() : ''
  const description = typeof x.description === 'string' ? x.description.trim() : ''
  const language = typeof x.language === 'string' ? x.language.toLowerCase() : ''
  const tags = Array.isArray(x.tags) ? [...new Set<string>(x.tags)] : []
  if (!isKey(x.owner)) throw Error('Invalid owner key')
  if (!Number.isSafeInteger(x.updated) || x.updated < 1 || x.updated > MAX_COUNTER)
    throw Error('Invalid updated timestamp')
  if (hasCtrl(name) || bytes(name) > 72) throw Error('Community name is too long or invalid')
  if (open && !name) throw Error('A public community needs a name')
  if (hasCtrl(description) || bytes(description) > 280) throw Error('Community description is too long or invalid')
  if (!DISCOVER_CATEGORIES.includes(x.category)) throw Error('Unknown discover category')
  if (tags.length > 10) throw Error('Too many discover tags')
  for (const t of tags)
    if (typeof t !== 'string' || !t.length || t.length > 32 || !TAG.test(t)) throw Error('Invalid discover tag')
  if (language && !LANG.test(language)) throw Error('Invalid discover language')
  if (!Number.isSafeInteger(x.members) || x.members < 0 || x.members > 100_000_000)
    throw Error('Invalid member count')
  let invite = ''
  if (open) {
    invite = typeof x.invite === 'string' ? x.invite : ''
    if (!invite.startsWith('FC2.') || invite.length > 2048 || !INVITE_REST.test(invite.slice(4)))
      throw Error('Invalid public invite')
  } else if (x.invite !== undefined && x.invite !== null && x.invite !== '') {
    throw Error('A closed community must not carry an invite')
  }
  return {
    v: 1,
    owner: x.owner,
    updated: x.updated,
    name,
    description,
    category: x.category,
    tags,
    language,
    members: x.members,
    open,
    invite,
  }
}

// Build a fully signed entry. `owner` is always derived from the seed so the body
// and signature can never disagree; `updated` defaults to now.
export function makeDiscoverEntry(seed: string, input: any = {}): DiscoverEntry {
  const body = discoverBody({
    ...input,
    owner: pub(seed),
    updated: input.updated === undefined ? Date.now() : input.updated,
  })
  return { ...body, sig: sign(seed, ['discover', body]) }
}

// Validate a complete entry including its signature over the signer's key.
// Never throws; returns false on any malformed/tampered input.
export function validDiscoverEntry(entry: any): boolean {
  try {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false
    const body = discoverBody(entry)
    if (typeof entry.sig !== 'string' || entry.sig.length !== 86) return false
    return verify(body.owner, ['discover', body], entry.sig) === true
  } catch {
    return false
  }
}

// Sanitized open entries (valid + open, signature stripped), sorted by members
// desc then name then owner for a deterministic ordering.
export function openDiscoverEntries(doc: any): DiscoverEntry[] {
  const out: DiscoverEntry[] = []
  for (const e of Array.isArray(doc?.entries) ? doc.entries : []) {
    if (!e || e.open !== true) continue
    if (!validDiscoverEntry(e)) continue
    out.push(discoverBody(e))
  }
  return out.sort(
    (a, b) => b.members - a.members || a.name.localeCompare(b.name) || a.owner.localeCompare(b.owner),
  )
}
