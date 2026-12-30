// Pure state/validation helpers for the Community settings page.
// Every field comes from the owner-signed layout; default safely when missing.

export const SETTINGS_SECTION_IDS = ['general', 'discover', 'access', 'history'] as const

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number]

export function parseSettingsSection(value: unknown): SettingsSectionId | null {
  return typeof value === 'string' && (SETTINGS_SECTION_IDS as readonly string[]).includes(value)
    ? (value as SettingsSectionId)
    : null
}

export interface PreserveStatus {
  room?: string
  enabled: boolean
  channels?: string[] | null
  updated_at?: number | null
  delegate: boolean
  delegate_scopes?: string[]
  last_check: {
    at: number
    available: number
    missing: number
    corrupt: number
    changed: number
    repaired: string[]
    skipped_changed: string[]
    failed: { logical_id: string; error: string }[]
  } | null
}

export interface CommunitySettingsForm {
  name: string
  rules: string
  description: string
  openJoin: boolean
  category: string
  tags: string
  language: string
  listed: boolean
  requests: boolean
  size: string
  preserve: boolean | null
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '')

export function settingsFromSpace(
  space: any,
  maxSize: unknown,
  preserve: boolean | null = null,
): CommunitySettingsForm {
  const size = Number(maxSize)
  return {
    name: text(space?.name),
    rules: text(space?.rules),
    description: text(space?.description),
    openJoin: !!space?.openJoin,
    category: text(space?.discoverCategory) || 'other',
    tags: Array.isArray(space?.discoverTags) ? space.discoverTags.filter((t: unknown) => typeof t === 'string').join(', ') : '',
    language: text(space?.discoverLanguage),
    listed: !!space?.listed,
    requests: !!space?.openRequests,
    size: String(Number.isFinite(size) && size > 0 ? size : 64000),
    preserve,
  }
}

export function parseTags(value: string): string[] {
  return String(value || '')
    .split(',')
    .map((t) => t.trim().toLowerCase().replace(/\s+/g, '-'))
    .filter((t) => /^[a-z0-9-]+$/.test(t))
    .filter((t, i, all) => all.indexOf(t) === i)
    .slice(0, 10)
}

export function validateCommunitySettings(form: CommunitySettingsForm): Record<string, string> {
  const errors: Record<string, string> = {}
  const name = form.name.trim()
  if (!name) errors.name = 'Enter a community name.'
  else if (name.length > 48) errors.name = 'Name must be at most 48 characters.'
  const description = form.description.trim()
  if (/[\u0000-\u001F\u007F-\u009F]/.test(description))
    errors.description = 'Description contains invalid control characters.'
  else if (new TextEncoder().encode(description).length > 280)
    errors.description = 'Description must be at most 280 bytes. Shorten it (about 140 Vietnamese characters).'
  const language = form.language.trim().toLowerCase()
  if (language && !/^[a-z]{2,8}$/.test(language))
    errors.language = 'Language code must be 2–8 lowercase letters (e.g. en, vi).'
  const size = Number(form.size)
  if (!Number.isInteger(size) || size < 1000 || size > 64000)
    errors.size = 'Use 1,000 to 64,000 bytes.'
  return errors
}

export function sameSettings(a: CommunitySettingsForm, b: CommunitySettingsForm): boolean {
  if (
    a.name !== b.name ||
    a.rules !== b.rules ||
    a.description !== b.description ||
    a.openJoin !== b.openJoin ||
    a.category !== b.category ||
    a.tags !== b.tags ||
    a.language !== b.language ||
    a.listed !== b.listed ||
    a.requests !== b.requests ||
    a.size !== b.size
  )
    return false
  return a.preserve === null || b.preserve === null || a.preserve === b.preserve
}
