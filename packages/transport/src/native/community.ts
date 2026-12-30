import { dec, enc } from '@freecord/crypto/codec'
import { b64, decrypt, encrypt, pair, policy, pub, raw, row, scope, secret, sign, verify } from '@freecord/crypto'
import { canPost, defaults } from '@freecord/web/model'
import { allScopes, check, cleanSpace, CREATE_ATTEMPTS, CREATE_CONCURRENCY, eq, isKey, now, pageChannel, sorted, str, validNick } from '../helpers.ts'
import type { Native } from '../native.ts'
import { channelV3Scopes, provisionChannelJournal } from './paging.ts'
import type { Doc, Policy, Scope, Space, User } from '../types.ts'

export function rooms(host: Native) {
  return Object.entries(host.users).map(([owner_key, u]) => ({ owner_key, name: u.name, contract_key: host.net.describe(scope(owner_key, 'guild')).id, self_member_id: pub(u.seed), owner: pub(u.seed) === owner_key }))
}

export function makePolicy(host: Native, u: User, s: Scope, space: Space, members: string[], d?: any): Policy {
  const c = pageChannel(space, s[3])
  const read = c?.read ? sorted([s[1], ...members.filter((x: string) => space.assign![x] === c!.read)]) : null
  let write = ['*']
  if (c && (read || c.write || c.type === 'announcement')) write = sorted(members.filter((k: string) => (!read || read.includes(k)) && canPost(space, c, k, s[1], 0)))
  if (['listing', 'guild', 'audit', 'admissions'].includes(s[2])) write = []
  if (s[2] === 'moderation') write = sorted((space.deputies || []).filter((k: string) => members.includes(k)))
  if (s[2] === 'requests') write = space.openRequests ? ['*'] : []
  const epoch = u.epoch, p = d?.p, deny = sorted(space.blockedKeys || [])
  if (p && eq(write, p.write) && eq(deny, p.deny) && p.epoch === epoch && eq(read || [], Object.keys(p.boxes).sort())) return p
  const v = (p?.v || 0) + 1, boxes: Record<string, string> = {}, signScope = host.policyScope(s)
  if (read) {
    const key = secret()
    for (const who of read) boxes[who] = encrypt(pair(u.seed, who, s[1]), key, [signScope, v, who])
  }
  return policy(u.seed, signScope, { v, epoch, write, deny, boxes, carry: d?.rows.map((x: any) => x.sig).sort() || [] })
}

export async function init(host: Native, u: User, s: Scope, space: Space, members: string[]): Promise<void> {
  const p = host.makePolicy(u, s, space, members), rows: any[] = []
  if (s[2] === 'guild') rows.push(host.encode(u, s, p, 'space', 'space', space))
  if (s[2] === 'members') rows.push(host.encode(u, s, p, 'profile', 'profile', { k: 'profile', nickname: u.nick, bio: '', status: 'Available', ...host.linkFor(s[1], pub(u.seed)) }))
  if (s[2] === 'listing') rows.push(host.encode(u, s, p, 'listing', 'listing', { name: space.listed ? space.name : '', listed: !!space.listed }))
  const d = { p, rows }
  const id = await host.net.create(s, d); host.cache.set(id, { doc: d, time: now(), kind: s[2] })
}

// A community is ~24 contracts; flooding the peer with all PUTs at once makes the
// last ones exceed the stdlib's 30s request timeout. Send a few at a time, retry
// transient failures, and keep finished scopes so a manual Retry only does the rest.
export async function retrying(host: Native, fn: () => Promise<any>): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    try { return await fn() }
    catch (e: any) {
      if (attempt >= CREATE_ATTEMPTS || !/timeout|disconnect/i.test(e?.message || '')) throw e
      await new Promise((r) => setTimeout(r, host.retryDelay * attempt))
    }
  }
}

export async function create(host: Native, p: any): Promise<{ room: string }> {
  const name = str(p.name, 72), nick = validNick(p.nick), key = JSON.stringify([name, nick, !!p.public])
  let d: any = host.draft
  if (d?.key !== key) {
    const seed = secret(), room = pub(seed)
    const u = { seed, nick, name, public: !!p.public, keys: { 1: secret() }, past: {}, epoch: 1 }
    const layout = { ...defaults(), name, v: 1, public: u.public, blockedKeys: [], deputies: [], history: 500, size: 64000 }
    d = host.draft = { key, room, u, layout, scopes: allScopes(room, layout), done: new Set<string>() }
  }
  const total = d.scopes.length, report = () => { if (typeof p.progress === 'function') p.progress(d.done.size, total) }
  const queue = d.scopes.filter((s: Scope) => !d.done.has(s.join('/'))); let failure: any
  report()
  await Promise.all(Array.from({ length: Math.min(CREATE_CONCURRENCY, queue.length) }, async () => {
    while (!failure && queue.length) {
      const s = queue.shift()
      try { await host.retrying(() => host.init(d.u, s, d.layout, [d.room])); d.done.add(s.join('/')); report() }
      catch (e) { failure ??= e }
    }
  }))
  if (failure) {
    const slow = /timeout|disconnect/i.test(failure.message || '')
    const err: any = Error(`${slow ? 'Freenet is slow to answer' : failure.message || 'Could not create the community'}. ${d.done.size} of ${total} parts are saved, so nothing is lost. Press Retry to continue.`)
    err.done = d.done.size; err.total = total; err.cause = failure
    throw err
  }
  host.draft = null
  host.users[d.room] = d.u; host.persist()
  return { room: d.room }
}

export async function layout(host: Native, room: string, u: User): Promise<Space> {
  const s = scope(room, 'guild'), d = await host.read(s), me = pub(u.seed)
  check(!d.p.deny.includes(me) && !d.p.deny.includes(u.auth?.[0] as string), 'Your membership has been revoked.')
  if (d.p.epoch > u.epoch!) {
    const keys = JSON.parse(d.rows[0].data)[3]?.[me]
    check(keys, 'Your keys are out of date. Ask the owner for a new invite.')
    u.keys![d.p.epoch] = decrypt(pair(u.seed, room, room), keys, [room, d.p.epoch, me])
    u.epoch = d.p.epoch; host.persist()
  }
  const layout = cleanSpace(host.decode(u, s, d.p, d.rows[0]))
  if (u.name !== layout.name) { u.name = layout.name; host.persist() }
  return layout
}

export async function saveLayout(host: Native, room: string, u: User, space: Space, rotate = false): Promise<{ version: number }> {
  check(pub(u.seed) === room, 'Only the community owner can change access')
  const prior = await host.layout(room, u)
  check(space.v > prior.v, 'Outdated layout. Refresh first.')
  cleanSpace(space)
  const known = new Set(prior.channels.map((c) => c.id))
  const added = space.channels.filter((c) => !known.has(c.id))
  // Only communities that are (or were) Public ever touch the shared directory;
  // a never-public private community must not pay a directory read per save.
  const shouldSync = !!(prior.openJoin || space.openJoin || prior.discoverPublished || space.discoverPublished)
  if (space.openJoin) space.discoverPublished = true
  const roster = await host.read(scope(room, 'members'), true)
  const keys = roster.rows.filter((x) => !space.blockedKeys?.includes(x.who) && !space.blockedKeys?.includes(x.auth[0])).map((r) => r.who)
  if (prior.openJoin && !space.openJoin) rotate = true
  if (rotate) { u.epoch = u.epoch! + 1; u.keys![u.epoch] = secret(); host.persist() }
  // Deterministic v3 pages are not listed in the layout; enumerate them from
  // each paged channel's head hint so policy rotation/revocation still reaches
  // every existing page.
  const v3Scopes: Scope[] = []
  // New channels have no v3 contracts yet; only previously existing channels
  // can own pages/journal segments (and removed ones still need revocation).
  const lists = await Promise.all(
    prior.channels.map((c) => channelV3Scopes(host, room, u, c.id, !!(space.channels.find((x) => x.id === c.id) || c).paged)),
  )
  for (const list of lists) v3Scopes.push(...list)
  const old = new Map<string, Scope>([...allScopes(room, prior), ...v3Scopes].map((s): [string, Scope] => [s.join('/'), s]))
  const active = [...allScopes(room, space), ...v3Scopes], seen = new Set(active.map((s) => s.join('/')))
  const newScopes = active.filter((s) => s[2] !== 'guild' && !old.has(s.join('/')))
  // Creating a channel adds ~5 scope contracts; create up to 4 at a time like
  // `create` so a layout save does not pay one network PUT timeout per scope.
  const queue = [...newScopes]
  let initFailure: any
  await Promise.all(
    Array.from({ length: Math.min(CREATE_CONCURRENCY, queue.length) }, async () => {
      while (!initFailure && queue.length) {
        const s = queue.shift()!
        try {
          await host.retrying(() => host.init(u, s, space, keys))
        } catch (e) {
          initFailure ??= e
        }
      }
    }),
  )
  if (initFailure) throw initFailure
  const existing = new Map<string, Scope>()
  for (const s of active) if (old.has(s.join('/')) && s[2] !== 'guild') existing.set(s.join('/'), s)
  for (const s of old.values()) if (!seen.has(s.join('/')) && s[2] !== 'guild') existing.set(s.join('/'), s)
  const loaded = await Promise.all([...existing.values()].map(async (s) => [s, await host.read(s)] as const))
  const changes: { s: Scope; d: Doc; p: Policy }[] = []
  for (const [s, d] of loaded) {
    let p: Policy = host.makePolicy(u, s, space, keys, d)
    if (!seen.has(s.join('/'))) p = policy(u.seed, s, { v: d.p.v + 1, epoch: u.epoch, write: [], carry: d.rows.map((r) => r.sig) })
    if (p.sig !== d.p.sig) changes.push({ s, d, p })
  }
  for (const { s, d, p } of changes) await host.update(s, { p, rows: d.rows })
  for (const c of added) await host.provisionChannelJournal(room, u, space, c.id)
  const s = scope(room, 'guild'), d = await host.read(s)
  const gp = host.makePolicy(u, s, space, keys, d)
  const r = host.encode(u, s, gp, 'space', 'space', space, { rev: d.rows[0].rev + 1 })
  if (u.epoch! > 1) {
    const boxes: Record<string, string> = {}
    for (const k of keys) boxes[k] = encrypt(pair(u.seed, k, room), u.keys![u.epoch!], [room, u.epoch, k])
    const body = JSON.parse(r.data); body.push(boxes)
    Object.assign(r, row(u, s, gp, 'space', 'space', JSON.stringify(body), r.t, r.rev))
  }
  await host.update(s, { p: gp, rows: [r] })
  await host.putEntry(u, scope(room, 'audit'), 'audit', { log: space.log || 'Updated community', v: space.v })
  if (space.listed !== prior.listed || space.listed && (space.name !== prior.name || space.description !== prior.description || space.openRequests !== prior.openRequests)) await host.putEntry(u, scope(room, 'listing'), 'listing', { listed: !!space.listed, open: !!space.openRequests, name: space.listed ? space.name : '', description: space.listed ? space.description || '' : '' }, 'listing')
  if (shouldSync) await host.syncDiscover(room, u, space)
  return { version: space.v }
}

export function invite(host: Native, room: string, u: User): { code: string } {
  check(pub(u.seed) === room, 'Only the owner can issue invitations')
  const voucher = secret()
  const info = { room, epoch: u.epoch, key: u.keys![u.epoch!], public: u.public, voucher, grant: sign(u.seed, ['invite', room, pub(voucher)]) }
  return { code: 'FC2.' + b64(enc(info)) }
}

export async function accept(host: Native, p: any): Promise<{ room: string; room_owner_key: string }> {
  const code = str(p.code, 10240)
  check(code.startsWith('FC2.'), 'Expected a Freecord v2 invitation')
  const { room, epoch, key, public: open, voucher, grant } = dec(raw(code.slice(4)))
  check(isKey(room) && Number.isSafeInteger(epoch) && isKey(key) && isKey(voucher) && verify(room, ['invite', room, pub(voucher)], grant), 'Invalid invite signature')
  check(!Object.hasOwn(host.users, room), 'You already joined this community')
  const seed = secret(), who = pub(seed), nick = validNick(p.nick)
  const u: User = { seed, nick, auth: [pub(voucher), grant, sign(voucher, ['join', room, who])], epoch, keys: { [epoch]: key }, past: {}, public: !!open }
  const layout = await host.layout(room, u)
  check(u.public === !!layout.public, 'Invalid invite mode')
  await host.putEntry(u, scope(room, 'members'), 'profile', { k: 'profile', nickname: nick, status: 'Available', bio: '', ...host.linkFor(room, who) }, 'profile')
  host.users[room] = u; host.persist()
  return { room, room_owner_key: room }
}
