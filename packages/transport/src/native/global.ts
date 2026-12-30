import type { Native } from '../native.ts'
import type { Doc, Row, Scope, User } from '../types.ts'
import { decrypt, encrypt, pair, policy, pub, row, scope, secret, sign, verify } from '@freecord/crypto'
import { memberUid } from '@freecord/web/model'
import { bytes, check, isKey, mid, newId, now, validNick } from '../helpers.ts'
import { dec } from '../transport.ts'
import { markMissingPeek } from './paging.ts'

// Global (room-independent) identity, contacts and mailbox.
export function globalKey(host: Native): string {
  if (host.vaultCtx) return host.vaultCtx.seed
  if (!host.global?.seed) {
    host.global = { seed: secret() }
    host.persist()
  }
  return host.global.seed
}

export function linkFor(host: Native, room: string, memberKey: string): { uid: string; link: string } {
  const gs = host.globalKey()
  return { uid: pub(gs), link: sign(gs, ['link', room, memberKey]) }
}

// Current-generation only: avoids legacy probe migrations when a missing
// mailbox should fall back to a shared community instead of waiting.
export async function mailboxPeek(host: Native, s: Scope, timeoutMs = 0): Promise<Doc | null> {
  const { id } = host.net.describe(s), cached = host.cache.get(id)
  if (cached && now() - cached.time < 45000) return cached.doc
  let bytes
  if (timeoutMs > 0) {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      bytes = await Promise.race([
        host.net.peek(s),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Error('Profile lookup timed out')), timeoutMs)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  } else bytes = await host.net.peek(s)
  if (!bytes) return null
  const doc = dec(bytes)
  host.cache.set(id, { doc, time: now(), kind: s[2] })
  return doc
}

export async function roomMemberMap(
  host: Native,
  room: string,
  u: User,
  doc: Doc | null | undefined,
): Promise<Map<string, { uid: string; nickname: string }>> {
  const s = scope(room, 'members'), map = new Map<string, { uid: string; nickname: string }>()
  if (!doc) return map
  for (const r of doc.rows || []) {
    let x: any
    try {
      x = host.decode(u, s, doc.p, r)
    } catch {
      continue
    }
    if (!x || typeof x !== 'object') x = {}
    const uid = memberUid(room, r.who, x.uid, x.link, verify)
    if (uid) map.set(r.who, { uid, nickname: String(x.nickname || r.who.slice(0, 8)).slice(0, 48) })
  }
  return map
}

export async function findSharedRoom(
  host: Native,
  to: string,
): Promise<{ room: string; u: User; member: string; profile: any } | null> {
  for (const [room, u] of Object.entries(host.users)) {
    try {
      const s = scope(room, 'members'), d = await host.read(s)
      for (const r of d.rows) {
        let x: any
        try {
          x = host.decode(u, s, d.p, r)
        } catch {
          continue
        }
        if (x && memberUid(room, r.who, x.uid, x.link, verify) === to)
          return { room, u, member: r.who, profile: x }
      }
    } catch {}
  }
  return null
}

export async function ensureRoomLink(host: Native, room: string, u: User): Promise<void> {
  const s = scope(room, 'members'), me = pub(u.seed), d = await host.read(s)
  const prior = d.rows.find((r) => r.who === me && r.id === 'profile')
  let x: any = {}
  try {
    x = host.decode(u, s, d.p, prior as Row) || {}
  } catch {}
  const link = host.linkFor(room, me)
  if (x.uid === link.uid && x.link === link.link) return
  await host.putEntry(
    u,
    s,
    'profile',
    {
      k: 'profile',
      nickname: String(x.nickname || u.nick || 'Member').slice(0, 48),
      bio: typeof x.bio === 'string' ? x.bio : '',
      status: typeof x.status === 'string' ? x.status : 'Available',
      ...link,
    },
    'profile',
  )
}

async function ensureGlobal(host: Native, nick?: string): Promise<{ seed: string; owner: string }> {
  const seed = host.globalKey(), owner = pub(seed), u = { seed }
  const ids = scope(owner, 'identity')
  let idDoc = await host.readAbsent(ids)
  if (!idDoc) {
    const named =
      nick !== undefined ? validNick(nick) : Object.values(host.users).find((x) => x.nick)?.nick || 'Member'
    const pol = policy(seed, ids, { write: [] })
    const t = now(),
      data = JSON.stringify({ display_name: named, avatar: '', banner: '', bio: '', pronouns: '', created: t })
    const doc = { p: pol, rows: [row(u, ids, pol, 'set', 'identity', data, t, t)] }
    await host.net.create(ids, doc)
    host.cache.set(host.net.describe(ids).id, { doc, time: now(), kind: ids[2] })
  }
  for (const kind of ['mailbox', 'contacts', 'read_state']) {
    const s = scope(owner, kind)
    if (await host.readAbsent(s)) continue
    const pol = policy(seed, s, { write: kind === 'mailbox' ? ['*'] : [] })
    const doc = { p: pol, rows: [] }
    await host.net.create(s, doc)
    host.cache.set(host.net.describe(s).id, { doc, time: now(), kind: s[2] })
  }
  return { seed, owner }
}

export function gEnsure(host: Native, nick?: string): Promise<{ seed: string; owner: string }> {
  if (!host.gEnsureTask) {
    const task = ensureGlobal(host, nick).finally(() => {
      if (host.gEnsureTask === task) host.gEnsureTask = null
    })
    host.gEnsureTask = task
    return task
  }
  const pending = host.gEnsureTask
  if (nick === undefined) return pending
  return pending.then(async (res) => {
    const s = scope(res.owner, 'identity'), d = await host.readAbsent(s)
    const cur = d?.rows.find((r) => r.who === res.owner && r.id === 'identity')
    let old: any = {}
    try {
      old = JSON.parse(cur?.data || '{}')
    } catch {}
    if (old.display_name !== validNick(nick)) await host.gProfile({ display_name: validNick(nick) })
    return res
  })
}

export async function gMail(
  host: Native,
  seed: string,
  targetOwner: string,
  s: Scope,
  doc: Doc,
  id: string,
  obj: any,
  t = now(),
): Promise<Row> {
  const who = pub(seed)
  const ct = encrypt(pair(seed, targetOwner, targetOwner), obj, ['mail', targetOwner, who, id])
  check(ct.length <= 3600, 'Message is too long (max 2000 bytes of text)')
  const data = JSON.stringify({ sender: who, sealed: '', ct, expiry: 0 })
  check(bytes(data) <= 4096, 'Message is too large')
  const r = row({ seed }, s, doc.p, 'msg', id, data, t, t)
  await host.update(s, { p: doc.p, rows: [r] })
  return r
}

export function gDecodeMailbox(
  host: Native,
  seed: string,
  owner: string,
  doc: Doc | null | undefined,
): Array<{ row: Row; obj: any; dir: 'out' | 'in' }> {
  const out: Array<{ row: Row; obj: any; dir: 'out' | 'in' }> = []
  for (const r of doc?.rows || []) {
    if (r.op !== 'msg') continue
    let msg: any
    try {
      msg = JSON.parse(r.data)
    } catch {
      continue
    }
    if (!msg || typeof msg.ct !== 'string' || msg.sender !== r.who) continue
    let obj: any
    try {
      const key = r.who === owner ? pair(seed, owner, owner) : pair(seed, r.who, owner)
      obj = decrypt(key, msg.ct, ['mail', owner, r.who, r.id])
    } catch {
      continue
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue
    out.push({ row: r, obj, dir: r.who === owner ? 'out' : 'in' })
  }
  return out.sort((a, b) => a.row.t - b.row.t || a.row.id.localeCompare(b.row.id))
}

export async function gInit(host: Native, p: any = {}): Promise<{ self: { key: string; short: string } }> {
  const g = await host.gEnsure(typeof p.nick === 'string' ? p.nick : undefined)
  return { self: { key: g.owner, short: g.owner.slice(0, 8) } }
}

export async function gProfile(host: Native, p: any = {}): Promise<{ display_name: string; bio: string }> {
  const seed = host.globalKey(), owner = pub(seed)
  await host.gEnsure()
  const s = scope(owner, 'identity'), d = await host.readAbsent(s, true)
  check(d, 'Global identity is not initialized')
  const prior = d.rows.find((r) => r.who === owner && r.id === 'identity')
  let old: any = {}
  try {
    old = JSON.parse(prior?.data || '{}')
  } catch {}
  const displayName =
    p.display_name === undefined ? String(old.display_name || 'Member') : String(p.display_name).trim()
  check(displayName && bytes(displayName) <= 64, 'Invalid display name')
  const bio = p.bio === undefined ? (typeof old.bio === 'string' ? old.bio : '') : String(p.bio)
  check(bytes(bio) <= 512, 'Bio is too long (512 bytes)')
  const t = now(),
    obj = {
      display_name: displayName,
      avatar: typeof old.avatar === 'string' ? old.avatar : '',
      banner: typeof old.banner === 'string' ? old.banner : '',
      bio,
      pronouns: typeof old.pronouns === 'string' ? old.pronouns : '',
      created: Number.isSafeInteger(old.created) ? old.created : t,
    }
  const rev = prior ? Math.max(t, prior.rev + 1) : t
  const r = row({ seed }, s, d.p, 'set', 'identity', JSON.stringify(obj), t, rev)
  await host.update(s, { p: d.p, rows: [r] })
  return { display_name: obj.display_name, bio: obj.bio }
}

const LOOKUP_TIMEOUT_MS = 6000

export async function gLookup(
  host: Native,
  p: any = {},
  timeoutMs = LOOKUP_TIMEOUT_MS,
): Promise<{ key: string; profile: { display_name: string; bio: string } | null }> {
  check(isKey(p.key), 'Invalid key')
  const s = scope(p.key, 'identity'), key = s.join('/'), t = Date.now()
  if ((host.missingPeek.get(key) || 0) > t) return { key: p.key, profile: null }
  // Current-generation peek with a short bound: looking up an unknown User ID
  // must not wait minutes for missing-contract GETs + legacy migration probes.
  const d = await host.mailboxPeek(s, timeoutMs)
  if (!d) {
    markMissingPeek(host, key, t)
    return { key: p.key, profile: null }
  }
  host.missingPeek.delete(key)
  const r = d.rows
    .filter((x) => x.who === p.key && x.id === 'identity')
    .sort((a, b) => b.rev - a.rev || b.sig.localeCompare(a.sig))[0]
  if (!r) return { key: p.key, profile: null }
  let x: any
  try {
    x = JSON.parse(r.data)
  } catch {
    return { key: p.key, profile: null }
  }
  if (!x || typeof x.display_name !== 'string') return { key: p.key, profile: null }
  return {
    key: p.key,
    profile: {
      display_name: x.display_name.slice(0, 64),
      bio: typeof x.bio === 'string' ? x.bio.slice(0, 512) : '',
    },
  }
}

export async function gContact(
  host: Native,
  p: any = {},
): Promise<{ peer: string; state: string; label: string }> {
  const seed = host.globalKey(), self = pub(seed)
  await host.gEnsure()
  const peer = p.peer
  check(isKey(peer) && peer !== self, 'Invalid contact')
  const state = p.state
  check(['requested', 'friend', 'blocked', 'none'].includes(state), 'Invalid contact state')
  const label = typeof p.label === 'string' ? p.label : ''
  check(bytes(label) <= 32, 'Label is too long (32 bytes)')
  const cs = scope(self, 'contacts'), cd = await host.readAbsent(cs)
  check(cd, 'Global contacts are not initialized')
  if (state === 'requested' || state === 'friend')
    check(await host.readAbsent(scope(peer, 'mailbox')), 'This person has not opened Freecord yet.')
  const prior = cd.rows.find((r) => r.who === self && r.id === peer)
  const t = now(), rev = prior ? Math.max(t, prior.rev + 1) : t
  const r = row({ seed }, cs, cd.p, 'set', peer, JSON.stringify({ peer, state, label }), t, rev)
  await host.update(cs, { p: cd.p, rows: [r] })
  const rs = scope(peer, 'mailbox'), rd = await host.readAbsent(rs)
  if (rd) await host.gMail(seed, peer, rs, rd, newId(), { k: 'friend', state, to: peer, t }, t)
  else check(state === 'blocked' || state === 'none', 'This person has not opened Freecord yet.')
  return { peer, state, label }
}

export async function gSend(host: Native, p: any = {}): Promise<any> {
  const seed = host.globalKey(), self = pub(seed)
  await host.gEnsure()
  const to = p.to
  check(isKey(to) && to !== self, 'Invalid recipient')
  check(typeof p.text === 'string' && p.text.length > 0, 'Invalid or missing text')
  check(bytes(p.text) <= 2000, 'Direct messages are limited to 2000 bytes')
  const text = p.text
  const cs = scope(self, 'contacts'), cd = await host.readAbsent(cs)
  const cRow = cd?.rows
    .filter((r) => r.who === self && r.id === to)
    .sort((a, b) => b.rev - a.rev || b.sig.localeCompare(a.sig))[0]
  let cstate = 'none'
  try {
    cstate = JSON.parse(cRow?.data || '{}').state || 'none'
  } catch {}
  check(cstate !== 'blocked', 'Recipient is blocked')
  const ms = scope(self, 'mailbox'), md = await host.readAbsent(ms)
  check(md, 'Global mailbox is not initialized')
  const latest = (peer: string): any => {
    let f: any
    for (const m of host.gDecodeMailbox(seed, self, md)) {
      if (m.dir !== 'in' || m.row.who !== peer || m.obj.k !== 'friend') continue
      if (!f || m.row.t > f.t || (m.row.t === f.t && m.row.id > f.id))
        f = { t: m.row.t, id: m.row.id, state: m.obj.state }
    }
    return f?.state
  }
  check(latest(to) !== 'blocked', 'You cannot message this person')
  const t = now(), obj = { k: 'msg', to, text, t }
  const rs = scope(to, 'mailbox')
  let rd = await host.mailboxPeek(rs)
  if (!rd) {
    // The recipient may not have opened a global identity yet. Deliver in a
    // shared community's existing dm scope (like River) instead of waiting
    // for their mailbox contract to be created.
    const shared = await host.findSharedRoom(to)
    if (shared) {
      await host.ensureRoomLink(shared.room, shared.u)
      const id = newId()
      await host.putEntry(shared.u, scope(shared.room, 'dm'), 'dm', { text, global: true }, id, {
        to: shared.member,
      })
      return { ok: true, id: shared.member + '.' + id }
    }
    rd = await host.readAbsent(rs)
  }
  check(rd, 'This person has not opened Freecord yet.')
  await host.gMail(seed, to, rs, rd, newId(), obj, t)
  const copy = await host.gMail(seed, self, ms, md, newId(), { ...obj }, t)
  return { ok: true, id: mid(copy) }
}
