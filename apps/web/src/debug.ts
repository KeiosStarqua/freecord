// Pure projection of loaded snapshot storage metadata for the Debug panel.
// Everything shown here comes from the regular snapshot (topics + messages);
// no extra network reads or contract probes are made.

export interface DebugTopic {
  kind: string
  slot: string
  key: string
  rows: number
  version: number
}

export interface DebugContract extends DebugTopic {
  role: string
}

export interface DebugMessageGroup {
  source: string
  slot: string
  channel: string
  contract: string
  version: number | null
  rows: number | null
  messages: number
  first: string
  last: string
}

export interface DebugChannel {
  id: string
  name: string
  type: string
  paged: boolean
  mode: string
  legacyPages: number
  journalSegments: string[]
  contracts: DebugContract[]
  loadedRecords: number
}

export interface DebugInfo {
  build: string
  capturedAt: string
  activeChannel: string
  community: {
    name: string
    ownerKey: string
    layoutVersion: number
    epoch: number
    privacy: string
    openJoin: boolean
    historyBudget: number
    maxMessageSize: number
    selfKey: string
    loadedRecords: number
  } | null
  communityContracts: DebugContract[]
  channels: DebugChannel[]
  messageGroups: DebugMessageGroup[]
}

const MAIN_ROLES: Record<string, string> = {
  guild: 'Community layout',
  members: 'Members & profiles',
  audit: 'Community changes',
  dm: 'Direct messages',
  social: 'Friend requests',
  signals: 'Call signals',
  presence: 'Presence',
  requests: 'Member applications',
  listing: 'Community listing',
  reports: 'Reports',
  moderation: 'Moderation log',
  admissions: 'Admission decisions',
}

const CHANNEL_KINDS = new Set(['chat', 'files', 'events', 'votes', 'calls', 'activity', 'journal'])

const KIND_LABELS: Record<string, string> = {
  chat: 'Chat',
  files: 'Files',
  events: 'Events & polls',
  votes: 'Poll votes',
  calls: 'Call presence',
  activity: 'Activity & head hints',
  journal: 'Journal',
}

function parseSlot(slot: string, prefix: string): { n: string; id: string } | null {
  if (typeof slot !== 'string' || !slot.startsWith(prefix)) return null
  const rest = slot.slice(prefix.length)
  const dash = rest.indexOf('-')
  if (dash <= 0) return null
  const n = rest.slice(0, dash)
  const id = rest.slice(dash + 1)
  if (!id || !/^(0|[1-9][0-9]*)$/.test(n)) return null
  return { n, id }
}

function pageSlot(slot: string) {
  return parseSlot(slot, 'v3p-')
}

function journalSlot(slot: string) {
  return parseSlot(slot, 'v3j-')
}

function roleFor(topic: DebugTopic, channel?: any): string {
  if (topic.kind === 'journal') {
    const js = journalSlot(topic.slot)
    return js ? `${KIND_LABELS.journal} segment ${js.n}` : KIND_LABELS.journal
  }
  const page = pageSlot(topic.slot)
  const where = page
    ? `page ${page.n} (v3)`
    : channel?.pages?.includes(topic.slot)
      ? 'legacy page'
      : 'legacy index'
  return `${KIND_LABELS[topic.kind] || topic.kind} · ${where}`
}

function findChannel(space: any, topic: DebugTopic): any | null {
  if (MAIN_ROLES[topic.kind]) return null
  if (!CHANNEL_KINDS.has(topic.kind)) return null
  const channelId =
    topic.kind === 'journal'
      ? journalSlot(topic.slot)?.id
      : pageSlot(topic.slot)?.id ||
        space.channels?.find((c: any) => c.id === topic.slot || c.pages?.includes(topic.slot))?.id
  return (space.channels || []).find((c: any) => c.id === channelId) || null
}

function normalizeTopics(raw: any): DebugTopic[] {
  const seen = new Set<string>()
  const out: DebugTopic[] = []
  for (const t of Array.isArray(raw) ? raw : []) {
    if (!t || typeof t.key !== 'string' || typeof t.kind !== 'string') continue
    const topic: DebugTopic = {
      kind: t.kind,
      slot: typeof t.slot === 'string' ? t.slot : 'main',
      key: t.key,
      rows: Number.isFinite(Number(t.rows)) ? Number(t.rows) : 0,
      version: Number.isFinite(Number(t.version)) ? Number(t.version) : 0,
    }
    const id = `${topic.kind}\0${topic.slot}\0${topic.key}`
    if (seen.has(id)) continue
    seen.add(id)
    out.push(topic)
  }
  return out
}

function groupMessages(
  rawMessages: any[],
  topics: DebugTopic[],
  channels: any[],
): DebugMessageGroup[] {
  const byTopic = new Map(topics.map((t) => [`${t.kind}\0${t.slot}`, t]))
  const journalByChannel = new Map<string, DebugTopic[]>()
  for (const t of topics) {
    if (t.kind !== 'journal') continue
    const id = journalSlot(t.slot)?.id
    if (!id) continue
    const list = journalByChannel.get(id) || []
    list.push(t)
    journalByChannel.set(id, list)
  }
  for (const list of journalByChannel.values())
    list.sort((a, b) => BigInt(journalSlot(b.slot)!.n) > BigInt(journalSlot(a.slot)!.n) ? 1 : -1)

  const channelIds = new Set(channels.map((c: any) => c.id))
  const groups = new Map<string, DebugMessageGroup>()
  for (const msg of rawMessages) {
    if (!msg || typeof msg !== 'object') continue
    const source = typeof msg.source === 'string' ? msg.source : 'chat'
    const physical = typeof msg.physical === 'string' ? msg.physical : ''
    const channel = typeof msg.slot === 'string' && channelIds.has(msg.slot) ? msg.slot : ''
    let topic = byTopic.get(`${source}\0${physical}`)
    let slot = physical
    if (!topic && physical === 'journal' && channel) {
      topic = journalByChannel.get(channel)?.at(0)
      if (topic) slot = topic.slot
    }
    const contract = topic?.key || 'unavailable'
    const id = `${source}\0${slot}\0${contract}`
    const timestamp = typeof msg.timestamp === 'string' ? msg.timestamp : ''
    const existing = groups.get(id)
    if (existing) {
      existing.messages++
      if (timestamp && (!existing.first || timestamp < existing.first)) existing.first = timestamp
      if (timestamp && (!existing.last || timestamp > existing.last)) existing.last = timestamp
      continue
    }
    groups.set(id, {
      source,
      slot,
      channel,
      contract,
      version: topic?.version ?? null,
      rows: topic?.rows ?? null,
      messages: 1,
      first: timestamp,
      last: timestamp,
    })
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.messages - a.messages ||
      a.source.localeCompare(b.source) ||
      a.slot.localeCompare(b.slot) ||
      a.contract.localeCompare(b.contract),
  )
}

export function buildDebugInfo(
  data: any | null,
  opts: { build?: string; capturedAt?: string; activeChannel?: string } = {},
): DebugInfo {
  const empty: DebugInfo = {
    build: opts.build || '',
    capturedAt: opts.capturedAt || '',
    activeChannel: opts.activeChannel || '',
    community: null,
    communityContracts: [],
    channels: [],
    messageGroups: [],
  }
  if (!data || !data.space || typeof data.owner !== 'string') return empty

  const space = data.space
  const topics = normalizeTopics(data.topics)
  const rawMessages = Array.isArray(data.messages) ? data.messages : []
  const rawChannels = Array.isArray(space.channels) ? space.channels : []
  const channelContracts = new Map<string, DebugContract[]>()
  const communityContracts: DebugContract[] = []

  for (const topic of topics) {
    const channel = findChannel(space, topic)
    if (!channel) {
      communityContracts.push({ ...topic, role: MAIN_ROLES[topic.kind] || `${topic.kind} · main` })
      continue
    }
    const list = channelContracts.get(channel.id) || []
    list.push({ ...topic, role: roleFor(topic, channel) })
    channelContracts.set(channel.id, list)
  }

  const channels: DebugChannel[] = rawChannels.map((ch: any) => {
    const contracts = (channelContracts.get(ch.id) || []).sort(
      (a, b) => a.kind.localeCompare(b.kind) || a.slot.localeCompare(b.slot),
    )
    const hasV3 = contracts.some((c) => c.slot.startsWith('v3p-'))
    const chatLegacy = contracts.some(
      (c) => c.kind === 'chat' && !c.slot.startsWith('v3p-') && !c.slot.startsWith('v3j-'),
    )
    const mode = ch.paged
      ? contracts.length || hasV3
        ? 'v3 pages'
        : 'v3 pages (empty)'
      : hasV3
        ? chatLegacy
          ? 'Legacy + v3 pages'
          : 'v3 pages (flag pending)'
        : 'Legacy index'
    return {
      id: String(ch.id),
      name: String(ch.name || ch.id),
      type: String(ch.type || 'text'),
      paged: !!ch.paged,
      mode,
      legacyPages: Array.isArray(ch.pages) ? ch.pages.length : 0,
      journalSegments: contracts
        .filter((c) => c.kind === 'journal')
        .map((c) => journalSlot(c.slot)?.n || c.slot),
      contracts,
      loadedRecords: rawMessages.filter((m: any) => m?.slot === ch.id).length,
    }
  })

  const config = data.config || {}
  return {
    build: opts.build || '',
    capturedAt: opts.capturedAt || '',
    activeChannel: opts.activeChannel || '',
    community: {
      name: String(space.name || ''),
      ownerKey: data.owner,
      layoutVersion: Number(space.v) || 0,
      epoch: Number(config.epoch) || 0,
      privacy: String(config.privacy_mode || ''),
      openJoin: !!space.openJoin,
      historyBudget: Number(config.max_recent_messages) || 0,
      maxMessageSize: Number(config.max_message_size) || 0,
      selfKey: typeof data.self === 'string' ? data.self : '',
      loadedRecords: rawMessages.length,
    },
    communityContracts,
    channels,
    messageGroups: groupMessages(rawMessages, topics, rawChannels),
  }
}
