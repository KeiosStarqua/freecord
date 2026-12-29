// Deterministic dynamic pagination for channel chat (Freecord v3).
//
// A channel keeps its legacy contracts readable and appends new, bounded page
// contracts at deterministic slots derived from the immutable channel id. The
// highest verified page is advertised as a signed head record stored in the
// channel's existing `activity` scope (no new WASM kind needed). Hints are
// advisory: readers validate them against the page contract itself.
export const PAGE_SLOT_PREFIX = 'v3p-'
export const HEAD_ID = 'pagination'
// Soft rollover starts a new page; the hard cap is the JS admission limit for
// new pages. The existing `chat` contract still allows up to 2048 rows.
export const PAGE_SOFT_ENTRIES = 768
export const PAGE_HARD_ENTRIES = 1024
export const PAGE_CONTRACT_ROWS = 2048
// Byte budgets keep a page far below the 6,000,000-byte contract state cap,
// leaving headroom for concurrent writers and policy metadata.
export const PAGE_SOFT_BYTES = 4_000_000
export const PAGE_HARD_BYTES = 5_000_000
export const MAX_PAGE = (1n << 64n) - 1n
const CHANNEL_ID = /^[A-Za-z0-9_-]{1,64}$/
const CANONICAL_PAGE = /^(0|[1-9][0-9]*)$/

export function formatPage(value) {
  let n
  try {
    n = typeof value === 'bigint' ? value : BigInt(value)
  } catch {
    throw Error('Invalid page number')
  }
  if (n < 0n || n > MAX_PAGE) throw Error('Page number out of range')
  return n.toString()
}

export function parsePage(value) {
  if (typeof value !== 'string' || !CANONICAL_PAGE.test(value)) return null
  try {
    const n = BigInt(value)
    return n <= MAX_PAGE ? n : null
  } catch {
    return null
  }
}

export function nextPage(value) {
  return formatPage(BigInt(formatPage(value)) + 1n)
}

export function pageSlot(channelId, page) {
  if (typeof channelId !== 'string' || !CHANNEL_ID.test(channelId)) throw Error('Invalid channel id')
  const slot = PAGE_SLOT_PREFIX + formatPage(page) + '-' + channelId
  if (slot.length > 128) throw Error('Page slot too long')
  return slot
}

export function parsePageSlot(slot) {
  if (typeof slot !== 'string' || slot.length > 128 || !slot.startsWith(PAGE_SLOT_PREFIX)) return null
  const rest = slot.slice(PAGE_SLOT_PREFIX.length)
  const dash = rest.indexOf('-')
  if (dash <= 0) return null
  const page = rest.slice(0, dash)
  const channelId = rest.slice(dash + 1)
  if (parsePage(page) === null || !CHANNEL_ID.test(channelId)) return null
  return { channelId, page }
}

export function headRecord(channelId, tailHint) {
  if (typeof channelId !== 'string' || !CHANNEL_ID.test(channelId)) throw Error('Invalid channel id')
  return { k: 'pagination', channel: channelId, tailHint: formatPage(tailHint) }
}

export function parseHeadRecord(value, channelId) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if (Object.keys(value).length !== 3 || value.k !== 'pagination' || value.channel !== channelId) return null
  if (parsePage(value.tailHint) === null) return null
  return { channel: channelId, tailHint: value.tailHint }
}

// Deterministic highest-hint merge (no wall-clock timestamps): highest page
// wins; equal hints use the canonical signed row (`sig`, then `who`).
export function mergeHeadHints(records) {
  let best = null
  for (const r of records || []) {
    if (!r || parsePage(r.tailHint) === null) continue
    if (!best) {
      best = { who: r.who, sig: r.sig, tailHint: r.tailHint }
      continue
    }
    const a = BigInt(r.tailHint)
    const b = BigInt(best.tailHint)
    if (a > b || (a === b && (String(r.sig || '') > String(best.sig || '') || (String(r.sig || '') === String(best.sig || '') && String(r.who || '') > String(best.who || '')))))
      best = { who: r.who, sig: r.sig, tailHint: r.tailHint }
  }
  return best
}
