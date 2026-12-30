// Pure projection of the global Home snapshot (`g-snapshot`). All fields are
// untrusted network data: validate shapes, ignore malformed rows, never throw.

export const MAX_DM_BYTES = 2000

export type HomeTab = 'online' | 'all' | 'pending' | 'add'

export interface HomeContact {
  peer: string
  state: 'friend' | 'requested' | 'blocked' | 'none'
  label: string
  online: boolean
}

export interface HomeMessage {
  id: string
  dir: 'in' | 'out'
  text: string
  t: number
}

export interface HomeConversation {
  peer: string
  name: string
  last: string
  t: number
  messages: HomeMessage[]
}

export interface HomeView {
  selfKey: string
  selfShort: string
  displayName: string
  bio: string
  contacts: HomeContact[]
  conversations: HomeConversation[]
  incoming: string[]
  outgoing: string[]
  friends: HomeContact[]
  blocked: Set<string>
  read: Record<string, number>
}

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max = 20000): string => (typeof v === 'string' ? v.slice(0, max) : '')
const keyOf = (v: unknown): string => {
  if (typeof v !== 'string') return ''
  return /^[A-Za-z0-9_-]{16,128}$/.test(v) ? v : ''
}

export function normalizeTime(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (v > 1e12) return v
    if (v > 1e9) return v * 1000
    return v
  }
  if (typeof v === 'string') {
    const parsed = Date.parse(v)
    if (Number.isFinite(parsed)) return parsed
    const n = Number(v)
    if (Number.isFinite(n) && n > 0) return normalizeTime(n)
  }
  return 0
}

export const shortKey = (key: string): string => (key ? key.slice(0, 8) : '')

export const avatarIndexFor = (key: string): number => {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return h % 16
}

export const bytesLength = (s: string): number => new TextEncoder().encode(s).length

const peerList = (value: unknown): string[] => {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const key =
      typeof item === 'string'
        ? keyOf(item)
        : isObject(item)
          ? keyOf(item.peer) || keyOf(item.key) || keyOf(item.id)
          : ''
    if (key && !out.includes(key)) out.push(key)
  }
  return out
}

export function normalizeHome(raw: unknown): HomeView {
  const data = isObject(raw) ? raw : {}
  const self = isObject(data.self) ? data.self : {}
  const selfKey = keyOf(self.key)
  const selfShort = text(self.short, 32) || shortKey(selfKey)
  const profile = isObject(data.profile) ? data.profile : {}
  const displayName = (typeof profile.display_name === 'string' ? profile.display_name : text(data.displayName, 80)).slice(0, 80)
  const bio = (typeof profile.bio === 'string' ? profile.bio : text(data.bio, 400)).slice(0, 400)

  const contacts: HomeContact[] = []
  const seenContacts = new Set<string>()
  if (Array.isArray(data.contacts)) {
    for (const row of data.contacts) {
      if (!isObject(row)) continue
      const peer = keyOf(row.peer)
      if (!peer || seenContacts.has(peer)) continue
      seenContacts.add(peer)
      const state = ['friend', 'requested', 'blocked', 'none'].includes(row.state) ? (row.state as HomeContact['state']) : 'none'
      contacts.push({
        peer,
        state,
        label: text(row.label, 80).trim(),
        online: row.online === true,
      })
    }
  }
  const blocked = new Set(contacts.filter((c) => c.state === 'blocked').map((c) => c.peer))

  const requests = isObject(data.requests) ? data.requests : {}
  const incoming = peerList(requests.incoming).filter((peer) => !blocked.has(peer))
  const outgoing = peerList(requests.outgoing).filter((peer) => !blocked.has(peer))
  const incomingSet = new Set(incoming)
  const outgoingSet = new Set(outgoing)
  const friends = contacts.filter(
    (c) =>
      !blocked.has(c.peer) &&
      !incomingSet.has(c.peer) &&
      !outgoingSet.has(c.peer) &&
      (c.state === 'friend' || c.state === 'requested'),
  )

  const conversations: HomeConversation[] = []
  const seenPeers = new Set<string>()
  const rawConversations = Array.isArray(data.conversations) ? data.conversations : []
  for (const row of rawConversations) {
    if (!isObject(row)) continue
    const peer = keyOf(row.peer)
    if (!peer || seenPeers.has(peer)) continue
    seenPeers.add(peer)
    const messages: HomeMessage[] = []
    if (Array.isArray(row.messages)) {
      row.messages.forEach((msg: unknown, index: number) => {
        if (!isObject(msg)) return
        const t = normalizeTime(msg.t)
        messages.push({
          id: text(msg.id, 120) || `${peer}-${index}`,
          dir: msg.dir === 'out' ? 'out' : 'in',
          text: text(msg.text, 20000),
          t,
        })
      })
    }
    messages.sort((a, b) => a.t - b.t)
    const lastMessage = messages.at(-1)
    const name = text(row.name, 80).trim()
    const last = text(row.last, 300) || lastMessage?.text.slice(0, 300) || ''
    const t = normalizeTime(row.t) || normalizeTime(row.last_t) || lastMessage?.t || 0
    conversations.push({ peer, name, last, t, messages })
  }
  conversations.sort((a, b) => b.t - a.t)

  const read: Record<string, number> = {}
  if (isObject(data.read)) {
    for (const [peer, at] of Object.entries(data.read)) {
      const key = keyOf(peer)
      if (key && typeof at === 'number' && Number.isSafeInteger(at) && at > 0) read[key] = at
    }
  }

  return { selfKey, selfShort, displayName, bio, contacts, conversations, incoming, outgoing, friends, blocked, read }
}

export function contactFor(view: HomeView | null | undefined, peer: string): HomeContact | undefined {
  return view?.contacts.find((c) => c.peer === peer)
}

export function peerName(view: HomeView | null | undefined, peer: string): string {
  if (!view) return shortKey(peer)
  const conversation = view.conversations.find((c) => c.peer === peer)
  return conversation?.name || contactFor(view, peer)?.label || shortKey(peer)
}

export function conversationFor(view: HomeView | null | undefined, peer: string): HomeConversation | undefined {
  return view?.conversations.find((c) => c.peer === peer)
}

export function unreadCount(conversation: HomeConversation, readAt: number | undefined): number {
  const since = readAt || 0
  return conversation.messages.filter((m) => m.dir === 'in' && m.t > since).length
}

export function newIncomingMessages(
  prev: HomeView,
  next: HomeView,
): { peer: string; message: HomeMessage }[] {
  const seen = new Set<string>()
  for (const conv of prev.conversations) for (const msg of conv.messages) seen.add(msg.id)
  const fresh: { peer: string; message: HomeMessage }[] = []
  for (const conv of next.conversations) {
    if (next.blocked.has(conv.peer)) continue
    for (const msg of conv.messages) {
      if (msg.dir === 'in' && !seen.has(msg.id)) fresh.push({ peer: conv.peer, message: msg })
    }
  }
  return fresh.sort((a, b) => a.message.t - b.message.t)
}

export function isOnlineContact(contact: HomeContact | undefined): boolean {
  return !!contact?.online && contact.state !== 'blocked'
}
