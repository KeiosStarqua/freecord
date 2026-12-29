// Pure projection + presentation helpers for the shared Discover directory.
// Entries arrive sanitized by the controller; still treat every string as
// untrusted display data (slice defensively, render only as React text).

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
] as const

export type DiscoverCategory = (typeof DISCOVER_CATEGORIES)[number]

// Keep these labels in sync with DISCOVER_CATEGORIES (and the contract's allowed list).
export const DISCOVER_CATEGORY_LABELS: Record<DiscoverCategory, string> = {
  gaming: 'Gaming',
  music: 'Music',
  entertainment: 'Entertainment',
  tech: 'Science & Tech',
  education: 'Education',
  student: 'Student Hubs',
  art: 'Art',
  social: 'Social',
  sports: 'Sports',
  other: 'Other',
}

export interface DiscoverEntry {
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
  sig: string
}

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** Coerce an untrusted entry into a safe shape for display (never throws). */
export function sanitizeDiscoverEntry(raw: unknown): DiscoverEntry | null {
  if (!isObject(raw)) return null
  const owner = text(raw.owner, 43)
  if (!owner) return null
  const category = DISCOVER_CATEGORIES.includes(raw.category) ? raw.category : 'other'
  const tags = Array.isArray(raw.tags)
    ? raw.tags.slice(0, 10).map((t) => text(t, 32)).filter(Boolean)
    : []
  return {
    owner,
    updated: num(raw.updated),
    name: text(raw.name, 72).trim(),
    description: text(raw.description, 280),
    category,
    tags,
    language: text(raw.language, 8),
    members: Math.max(0, num(raw.members)),
    open: raw.open === true,
    invite: text(raw.invite, 2048),
    sig: text(raw.sig, 86),
  }
}

export function categoryLabel(category: string): string {
  return (DISCOVER_CATEGORIES as readonly string[]).includes(category)
    ? DISCOVER_CATEGORY_LABELS[category as DiscoverCategory]
    : 'Other'
}

/** Filter + sort entries for a category tab and a trimmed lowercase query. */
export function selectDiscoverEntries(entries: DiscoverEntry[], category: string, query: string): DiscoverEntry[] {
  const q = query.trim().toLowerCase()
  const filtered = entries.filter((e) => {
    if (category !== 'home' && e.category !== category) return false
    if (!q) return true
    const hay = [e.name, e.description, e.category, e.language, ...e.tags].join(' ').toLowerCase()
    return hay.includes(q)
  })
  return filtered.sort((a, b) => b.members - a.members || a.name.localeCompare(b.name))
}
