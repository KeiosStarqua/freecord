// Objects are projected from independently authenticated Freecord contracts.
export type AnyObject = Record<string, any>

export interface Channel {
  id: string
  name: string
  topic: string
  type: string
  group: string
  slow?: number
  write?: string
  read?: string
  [key: string]: any
}

export interface Role {
  id: string
  name: string
  color: string
  announce?: boolean
  speak?: boolean
  [key: string]: any
}

export interface Space {
  k: string
  v: number
  channels: Channel[]
  roles: Role[]
  assign: Record<string, string>
  pins: string[]
  hidden: string[]
  timeouts: Record<string, { start?: number; end?: number }>
  words: string[]
  rules: string
  name: string
  emotes: { name: string; src: string }[]
  deputies?: string[]
  [key: string]: any
}

export const pack = JSON.stringify
export function unpack(text: unknown): AnyObject {
  if (typeof text === 'string') {
    try {
      const v = JSON.parse(text)
      if (v && typeof v.k === 'string') return v
    } catch {}
  }
  return { k: 'post', c: 'general', text: String(text ?? '') }
}
export const channels = (): Channel[] => [
  {
    id: 'general',
    name: 'general',
    topic: 'Open conversation for everyone',
    type: 'text',
    group: 'Community',
  },
  { id: 'lounge', name: 'Lounge', topic: 'Drop in and talk', type: 'voice', group: 'Voice channels' },
]
export const defaults = (): Space => ({
  k: 'space',
  v: 0,
  channels: channels(),
  roles: [],
  assign: {},
  pins: [],
  hidden: [],
  timeouts: {},
  words: [],
  rules: '',
  name: '',
  emotes: [],
})
export const validId = (id: unknown): boolean => typeof id === 'string' && /^[a-z0-9_-]{1,64}$/i.test(id)
const string = (x: unknown): x is string => typeof x === 'string'
function manifest(o: any): boolean {
  if (
    !Number.isSafeInteger(o.v) ||
    o.v < 1 ||
    !Array.isArray(o.channels) ||
    o.channels.length > 150 ||
    !o.channels.some((c: any) => c?.id === 'general')
  )
    return false
  if (
    !o.channels.every(
      (c: any) =>
        validId(c?.id) &&
        ['text', 'forum', 'announcement', 'voice', 'stage'].includes(c.type) &&
        [c.name, c.group, c.topic].every(string),
    )
  )
    return false
  return (
    ['pins', 'hidden', 'words'].every((k) => Array.isArray(o[k]) && o[k].every(string)) &&
    Array.isArray(o.roles) &&
    o.roles.every((r: any) => validId(r?.id) && string(r.name) && /^#[a-f0-9]{6}$/i.test(r.color)) &&
    ['timeouts', 'assign'].every((k) => o[k] && typeof o[k] === 'object') &&
    string(o.rules) &&
    string(o.name) &&
    Array.isArray(o.emotes) &&
    o.emotes.every((e: any) => string(e?.name) && string(e?.src))
  )
}
export function attachment(f: any): any {
  return f &&
    string(f.name) &&
    string(f.url) &&
    /^data:(?:image\/(?:png|jpeg|gif|webp)|audio\/(?:webm|ogg|mpeg|mp4)|application\/octet-stream);base64,[A-Za-z0-9+/]+=*$/.test(
      f.url,
    ) &&
    f.url.length < 710000
    ? f
    : null
}
// FreeMedia v1 reference: structural check only; decoding/verification happens
// in the media client before any fetch.
export function mediaRef(m: any): any {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null
  const keys = Object.keys(m)
  if (keys.length !== 4 || !['binding', 'descriptor', 'kind', 'v'].every((k) => Object.hasOwn(m, k))) return null
  if (m.kind !== 'media' || m.v !== 1) return null
  if (typeof m.binding !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(m.binding)) return null
  if (typeof m.descriptor !== 'string' || !/^[A-Za-z0-9_-]{1,6000}$/.test(m.descriptor)) return null
  return { kind: 'media', v: 1, binding: m.binding, descriptor: m.descriptor }
}
// Large attachments are committed by the final post. Resolve every part
// by its Freecord message ID and require the same authenticated sender throughout.
function resolveFile(f: any, key: string, chunks: Map<string, { key: string; data: any }>): any {
  if (!f?.parts) return attachment(f)
  if (
    !key ||
    !Array.isArray(f.parts) ||
    f.parts.length > 16 ||
    !f.parts.length ||
    new Set(f.parts).size !== f.parts.length
  )
    return null
  let url = ''
  for (const id of f.parts) {
    const chunk = chunks.get(id)
    if (!chunk || chunk.key !== key || typeof chunk.data !== 'string') return null
    url += chunk.data
    if (url.length >= 710000) return null
  }
  return attachment({ name: f.name, url })
}
export function canPost(space: Space, c: any, key: string, owner: string, at = Date.now()): boolean {
  if (key === owner) return true
  const timeout = space.timeouts[key]
  if (timeout?.start != null && timeout.end != null && timeout.start <= at && timeout.end > at) return false
  const role = space.roles.find((r) => r.id === space.assign[key])
  if (c.type === 'announcement' && !space.deputies?.includes(key) && role?.announce !== true) return false
  return !c.write || c.write === role?.id
}
// A room member profile carries a global identity key signed by that identity.
export function memberUid(
  room: string,
  memberKey: string,
  uid: unknown,
  link: unknown,
  verifier: (key: string, msg: unknown, sig: string) => boolean,
): string | undefined {
  if (typeof uid !== 'string' || typeof link !== 'string') return undefined
  if (!/^[A-Za-z0-9_-]{43}$/.test(uid) || typeof memberKey !== 'string' || typeof room !== 'string')
    return undefined
  try {
    return verifier(uid, ['link', room, memberKey], link) ? uid : undefined
  } catch {
    return undefined
  }
}
export function build(data: any, prior: any = null): AnyObject {
  const owner = data.me.room,
    me = data.me.verifying_key
  let space: Space = data.space || (prior && manifest(prior) ? prior : defaults()),
    checkpoint = -1
  const logs: AnyObject[] = [...(data.logs || [])],
    statuses = new Map<string, any>(),
    sessions = new Map<string, any>(),
    friends = new Map<string, any>(),
    signals: AnyObject[] = [],
    posts: AnyObject[] = [],
    votes: AnyObject[] = []
  const history = data.messages.map((m: any, i: number) => {
    const o = unpack(m.content),
      key = m.author_verifying_key
    if (!data.space && o.k === 'space' && key === owner && manifest(o)) {
      if (o.v >= space.v) {
        space = o as Space
        checkpoint = i
      }
      logs.push({ who: key, what: string(o.log) ? o.log : 'Updated community', at: m.timestamp })
    }
    return { o, m, key }
  })
  const hiddenByMods = new Set(
    (data.moderation || [])
      .filter((h: any) => h.who === owner || !h.message.startsWith(owner + '.'))
      .map((h: any) => h.message),
  )
  const chunks = new Map<string, { key: string; data: any }>(
    history
      .filter(({ o }: any) => o.k === 'part')
      .map(({ m, key, o }: any): [string, { key: string; data: any }] => [m.message_id, { key, data: o.data }]),
  )
  const members: any[] = data.members
    .filter((x: any) => x.verifying_key)
    .map((x: any) => (typeof x.uid === 'string' ? { ...x, uid: x.uid } : { ...x }))
  const byId = new Map<string, string | null>()
  for (const u of members) byId.set(u.member_id, byId.has(u.member_id) ? null : u.verifying_key)
  const byKey = new Map<string, any>(members.map((m: any) => [m.verifying_key, m]))
  for (const { m, o, key } of history as { m: any; o: any; key: string }[]) {
    const c: Channel | undefined = space.channels.find((x) => x.id === o.c)
    if (o.k === 'profile' && key && string(o.bio) && string(o.status)) statuses.set(key, o)
    if (o.k === 'call' && key && c && validId(o.sid) && ['voice', 'stage'].includes(c.type)) {
      if (!o.end) sessions.set(key, { ...o, key, at: Date.parse(m.timestamp) })
      else if (sessions.get(key)?.sid === o.sid) sessions.delete(key)
    }
    if (o.k === 'vote' && key && string(o.id) && Number.isInteger(o.option))
      votes.push({ key, o, at: Date.parse(m.timestamp) })
    if (o.k !== 'post' || !validId(o.c) || !string(o.text) || space.hidden.includes(m.message_id) || hiddenByMods.has(m.message_id))
      continue
    if (
      key !== owner &&
      (space.words.some((w) => w && o.text.toLowerCase().includes(w.toLowerCase())) ||
        (c && !canPost(space, c, key, owner, Date.parse(m.timestamp))))
    )
      continue
    const options =
      Array.isArray(o.options) &&
      o.options.length >= 2 &&
      o.options.length <= 10 &&
      o.options.every(string)
        ? o.options
        : null
    posts.push({
      ...m,
      join: m.content === 'joined the room',
      key,
      id: m.message_id,
      text: o.text,
      channel: o.c,
      root: string(o.root) ? o.root : null,
      art: o.art === 'field' || o.art === true,
      file: resolveFile(o.file, key, chunks),
      media: mediaRef(o.media),
      options,
      deadline: Number(o.deadline) || 0,
      event: Number(o.event) || 0,
      votes: new Map<string, number>(),
      data: o,
    })
  }
  const byMessage = new Map<string, any>(posts.map((x) => [x.id, x]))
  for (const { key, o, at } of votes as { key: string; o: any; at: number }[]) {
    const post = byMessage.get(o.id)
    if (!post?.options || (o.c && post.channel !== o.c) || o.option >= post.options.length || (post.deadline && at > post.deadline))
      continue
    if (o.option < 0) post.votes.delete(key)
    else post.votes.set(key, o.option)
  }
  const dms: AnyObject[] = []
  for (const t of data.inbox) {
    const peer = byId.get(t.counterparty)
    if (!peer) continue // A short ID may collide. Do not guess a DM recipient.
    const relation: { sent: boolean; received: boolean } = { sent: false, received: false }
    for (const msg of t.messages) {
      const own = msg.direction === 'outgoing',
        key = own ? me : peer
      const o = unpack(msg.body)
      if (o.k === 'rtc') {
        if (!own && o.to === me && o.from === key) signals.push({ ...o, token: msg.purge_token })
        continue
      }
      if (o.k === 'friend') {
        relation[own ? 'sent' : 'received'] = !!o.add
        continue
      }
      dms.push({
        key,
        id: msg.purge_token,
        channel: '@' + peer,
        text:
          o.k === 'post' && string(o.text)
            ? o.text
            : String(msg.body ?? 'Encrypted on another device'),
        file: attachment(o.file),
        media: mediaRef(o.media),
        nickname: byKey.get(key)?.nickname,
        timestamp: msg.timestamp,
        invite: !own && msg.is_invitation,
        dm: true,
      })
    }
    friends.set(peer, relation)
  }
  return {
    ...data,
    space,
    checkpoint,
    logs,
    posts,
    dms,
    members,
    byKey,
    byId,
    byMessage,
    owner,
    self: me,
    admin: owner === me,
    statuses,
    sessions,
    friends,
    signals,
  }
}
