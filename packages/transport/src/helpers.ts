// Pure validation, scope and small shared helpers used by the transport and
// the Native facade. No I/O and no transport state lives here.
import { b64, secret, scope } from '@freecord/crypto'
import { validId } from '@freecord/web/model'
import { parseJournalSlot, parsePageSlot } from './pagination.ts'
import type { Channel, Scope, Space } from './types.ts'

export function check(ok: unknown, why = 'Invalid request'): asserts ok {
  if (!ok) throw Error(why)
}

export const str = (s: unknown, max = 96): string => {
  check(typeof s === 'string' && s.trim() && s.length <= max, 'Invalid or missing text')
  return s.trim()
}

export const isKey = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{43}$/.test(s)

export const mid = (e: { who: string; id: string }): string => e.who + '.' + e.id

export const now = Date.now
export const stamp = (t: number): string => new Date(t).toISOString()

export const mainKinds = [
  'guild',
  'members',
  'audit',
  'dm',
  'social',
  'signals',
  'presence',
  'requests',
  'listing',
  'reports',
  'moderation',
  'admissions',
]

export const channelKinds = (c: Channel): string[] => [
  'chat',
  'files',
  'events',
  'votes',
  'activity',
  ...(['voice', 'stage'].includes(c.type || '') ? ['calls'] : []),
]

export const direct = new Set(['signals', 'social', 'dm', 'reports', 'requests', 'admissions'])
// A page adds storage while preserving stable logical channel and post IDs.
export const paged = ['chat', 'files', 'events', 'votes']

export const pageChannel = (space: Pick<Space, 'channels'>, slot: string): Channel | undefined => {
  const c = space.channels.find((c) => c.id === slot || c.pages?.includes(slot))
  if (c) return c
  const parsed = parsePageSlot(slot) || parseJournalSlot(slot)
  return parsed ? space.channels.find((c) => c.id === parsed.channelId) : undefined
}

export const allScopes = (room: string, space: Pick<Space, 'channels'>): Scope[] => [
  ...mainKinds.map((k) => scope(room, k)),
  ...space.channels.flatMap((c) => [
    ...channelKinds(c).map((k) => scope(room, k, c.id)),
    ...(c.pages || []).flatMap((page: string) => paged.map((k) => scope(room, k, page))),
  ]),
]

export const bytes = (s: string): number => new TextEncoder().encode(s).length
export const VAULT_SALT = b64(new TextEncoder().encode('freecord-vault-1'))
export const newId = (): string => b64(crypto.getRandomValues(new Uint8Array(15)))
export const sorted = (a: string[]): string[] => [...new Set(a)].sort()
export const eq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
export const validNick = (n: unknown): string => str(n, 48)

export const NOT_FOUND = /not found|missing contract/i
export const TRANSIENT = /timeout|disconnect/i

export const CREATE_CONCURRENCY = 4
export const CREATE_ATTEMPTS = 3
// Store keys shorter than a 43-char room key so they can never collide.
export const RECONCILE_KEY = 'reconcile'
export const GLOBAL_KEY = 'global'
export const OUTBOX_KEY = '_outbox'
export const RETENTION_KEY = '_retention'
export const PRESERVE_KEY = '_preserve'

export const cleanSpace = (x: any): Space => {
  check(x?.k === 'space' && Number.isSafeInteger(x.v) && x.v >= 1, 'Invalid layout version')
  check(
    Array.isArray(x.channels) && x.channels.length <= 48 && x.channels.some((c: Channel) => c.id === 'general' && !c.read),
    'A community requires #general and up to 48 channels',
  )
  const keys = new Set<string>()
  for (const c of x.channels as Channel[]) {
    check(validId(c.id) && c.id !== 'main' && !keys.has(c.id) && ['text', 'announcement', 'voice', 'stage', 'forum'].includes(c.type || ''))
    keys.add(c.id)
    if (c.paged !== undefined) check(c.paged === true, 'Invalid channel pagination flag')
    if (c.pages) {
      check(Array.isArray(c.pages) && c.pages.length <= 16, 'Channel storage page limit reached')
      for (const page of c.pages) {
        check(validId(page) && page !== 'main' && !keys.has(page))
        keys.add(page)
      }
    }
  }
  return x
}

export function newSecret(): string {
  return secret()
}
