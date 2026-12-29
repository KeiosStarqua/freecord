import { enc } from '@freecord/crypto/codec'
import { ident, pub, scope, sign } from '@freecord/crypto'
import { canPost, unpack } from '@freecord/web/model'
import { check, isKey, newId, now, sorted, stamp, str, validNick } from '../helpers.ts'
import type { Native } from '../native.ts'
import type { User } from '../types.ts'

export async function roomMutation(host: Native, room: string, u: User, op: string, p: any): Promise<any> {
  const self = pub(u.seed)
  let space = await host.layout(room, u)
  const save = (fields: any, log: string, rotate = false) => host.saveLayout(room, u, { ...space, ...fields, log, v: space.v + 1 }, rotate)
  if (op === 'decide') {
    check(self === room && isKey(p.target) && !space.blockedKeys?.includes(p.target), 'Owner approval required')
    const requests = await host.read(scope(room, 'requests'), true)
    check(requests.rows.some((r) => r.who === p.target), 'Unknown application')
    const decision = p.allow ? { allow: true, epoch: u.epoch, key: u.keys![u.epoch!], public: u.public, grant: sign(u.seed, ['admit', room, p.target]) } : { allow: false }
    return host.putEntry(u, scope(room, 'admissions'), 'decision', decision, p.target, { to: p.target })
  }
  if (op === 'page') {
    const c = space.channels.find((x) => x.id === p.c)
    check(c && self === room, 'Only the owner may allocate more storage')
    c.pages = [...(c.pages || []), newId()]
    return save({ channels: space.channels }, 'Added a history page to ' + c.name)
  }
  if (op === 'name') return save({ name: str(p.name, 72) }, 'Renamed community')
  if (op === 'limits') {
    check(Number.isInteger(p.size) && p.size >= 1000 && p.size <= 64000 && Number.isInteger(p.history) && p.history >= 50 && p.history <= 1000)
    return save({ size: p.size, history: p.history }, 'Changed interface preferences')
  }
  if (op === 'bans') return space.bans || []
  if (op === 'unban') {
    check(self === room && space.bans?.some((x: any) => x.key === p.target), 'Select a banned member')
    const bans = space.bans!.filter((x: any) => x.key !== p.target)
    const blockedKeys = sorted(bans.flatMap((x: any) => [x.key, x.ticket]).filter(Boolean))
    return save({ blockedKeys, bans }, 'Unbanned ' + p.target.slice(0, 10))
  }
  if (['ban', 'deputize', 'revoke-deputy'].includes(op)) {
    check(self === room && isKey(p.target) && p.target !== room, 'Owner action required')
    const subject = (await host.read(scope(room, 'members'), true)).rows.find((r) => r.who === p.target)
    check(subject, 'Unknown member')
    if (op === 'ban') {
      check(!space.blockedKeys?.includes(p.target), 'Already banned')
      const blockedKeys = sorted([...(space.blockedKeys || []), p.target, subject.auth[0]])
      return save({ blockedKeys, bans: [...(space.bans || []), { key: p.target, ticket: subject.auth[0], time: stamp(now()) }], deputies: (space.deputies || []).filter((k) => k !== p.target) }, 'Banned ' + p.target.slice(0, 10), true)
    }
    const deputies = new Set(space.deputies || [])
    if (op === 'deputize') deputies.add(p.target); else deputies.delete(p.target)
    return save({ deputies: [...deputies] }, op + ' ' + p.target.slice(0, 10))
  }
  if (op === 'nick' || op === 'send' && unpack(p.text).k === 'profile') {
    if (op === 'nick') u.nick = validNick(p.nick)
    const s = scope(room, 'members'), d = await host.read(s)
    const old = d.rows.find((r) => r.who === self)
    const obj = op === 'nick' ? host.decode(u, s, d.p, old as any) : unpack(p.text)
    const result = await host.putEntry(u, s, 'profile', { ...obj, nickname: u.nick, ...host.linkFor(room, self) }, 'profile')
    host.persist(); return result
  }
  if (op === 'report' || op === 'moderate') {
    const state = await host.snapshot(room, u)
    const target = state.messages.find((msg: any) => msg.message_id === p.id && ['chat', 'events'].includes(msg.source))
    check(target, 'This action needs a visible channel message')
    if (op === 'report') return host.putEntry(u, scope(room, 'reports'), 'report', { message: p.id, note: str(p.note, 800) }, newId(), { to: room })
    check(self === room || space.deputies?.includes(self), 'Moderator access required')
    check(target.author !== room || self === room, 'A deputy cannot hide owner messages')
    return host.putEntry(u, scope(room, 'moderation'), 'hide', { message: p.id, hidden: !!p.hidden }, ident(p.id))
  }
  if (op === 'presence') return host.putEntry(u, scope(room, 'presence'), 'presence', { status: String(p.status || 'Online').slice(0, 30) }, 'presence')
  if (op === 'move') {
    check(['rock', 'paper', 'scissors'].includes(p.move))
    check(space.channels.some((c) => c.id === p.c))
    return host.putEntry(u, scope(room, 'activity', p.c), 'move', { game: 'rps', move: p.move }, 'rps')
  }
  if (op === 'dm-accept') {
    const data = await host.snapshot(room, u)
    const invites = data.inbox.find((x: any) => x.counterparty === p.target)?.messages.filter((x: any) => x.direction === 'incoming' && x.is_invitation && (!p.other || x.body.includes(p.other)))
    check(invites?.length === 1, 'Select an unambiguous invitation')
    return host.accept({ nick: p.nick, code: invites[0].code })
  }
  if (op === 'purge') return host.putEntry(u, scope(room, 'dm'), 'purge', { id: p.id }, ident(p.id), { to: self })
  if (op === 'dm' || op === 'dm-invite') {
    check(isKey(p.target) && p.target !== self && !space.blockedKeys?.includes(p.target), 'Invalid recipient')
    const target = (await host.read(scope(room, 'members'))).rows.find((r) => r.who === p.target)
    check(target, 'Recipient is not in the community')
    if (op === 'dm-invite') {
      check(isKey(p.other) && Object.hasOwn(host.users, p.other))
      return host.putEntry(u, scope(room, 'dm'), 'invite', { room: p.other, ...host.invite(p.other, host.users[p.other]) }, newId(), { to: p.target })
    }
    const x = unpack(str(p.text, 64000))
    if (x.k === 'rtc') return host.putEntry(u, scope(room, 'signals'), 'rtc', { payload: x }, ident([p.target, x.sid, x.peer, x.type]), { to: p.target })
    if (x.k === 'friend') return host.putEntry(u, scope(room, 'social'), 'friend', { add: !!x.add }, ident(p.target), { to: p.target })
    return host.putEntry(u, scope(room, 'dm'), 'dm', { text: x.text, file: x.file, ...(x.media ? { media: x.media } : {}) }, newId(), { to: p.target })
  }
  const x = unpack(p.text || '')
  if (op === 'send' && x.k === 'space') {
    check(self === room, 'Only the owner may update community settings')
    check(x.v >= space.v, 'Reload before editing this layout')
    return host.saveLayout(room, u, { ...space, ...x, v: space.v + 1, blockedKeys: space.blockedKeys || [], bans: space.bans || [], public: space.public })
  }
  if (['send', 'reply', 'edit', 'delete', 'react', 'unreact'].includes(op)) {
    let prior: any, slot = x.c || 'general'
    if (p.id || x.k === 'vote') {
      const data = await host.snapshot(room, u)
      prior = data.messages.find((r: any) => r.message_id === (p.id || x.id))
      check(prior && ['chat', 'events'].includes(prior.source), 'Unknown source message')
      slot = prior.slot
    }
    const c = space.channels.find((c) => c.id === slot)
    const page = c?.pages?.at(-1) || slot
    check(c && canPost(space, c, self, room), 'You cannot post in this channel')
    if (op === 'react' || op === 'unreact') {
      const emoji = str(p.emoji, 40)
      return host.journalRecord(room, u, space, slot, 'reaction', 'reaction', ident(['reaction', p.id, emoji]), { post: p.id, emoji, enabled: op === 'react' }, { optimistic: !!p.optimistic })
    }
    if (x.k === 'vote') return host.putEntry(u, scope(room, 'votes', page), 'vote', { id: x.id, option: x.option }, ident(x.id))
    if (x.k === 'call') return host.putEntry(u, scope(room, 'calls', slot), 'call', x, 'call')
    if (x.k === 'part') return host.putEntry(u, scope(room, 'files', page), 'part', x)
    if (['delete', 'edit'].includes(op)) {
      check(prior.author === self, 'You can only change your own messages')
      const obj: any = { ...unpack(prior.content), text: x.text, edited: true }
      const pageOp = op === 'delete' ? 'delete' : prior.source === 'chat' ? 'post' : obj.event ? 'event' : 'poll'
      if (prior.source === 'chat' && c.type !== 'announcement') {
        return host.journalRecord(room, u, space, slot, op, pageOp, p.id.split('.')[1], op === 'delete' ? {} : obj, { forceScope: scope(room, prior.source, prior.physical), pageT: Date.parse(prior.timestamp), revFor: true, optimistic: !!p.optimistic })
      }
      return host.putEntry(u, scope(room, prior.source, prior.physical), pageOp, op === 'delete' ? {} : obj, p.id.split('.')[1], { t: Date.parse(prior.timestamp) })
    }
    check(x.k === 'post' && typeof x.text === 'string' && enc(x).length <= Math.min(space.size || 64000, 64000))
    const event = x.event ? 'event' : x.options ? 'poll' : 'post'
    const payload = { ...x, parent: op === 'reply' ? p.id : null }
    if (event === 'post') {
      return host.journalRecord(room, u, space, slot, 'post', 'post', newId(), payload, { optimistic: !!p.optimistic })
    }
    return host.putEntry(u, scope(room, 'events', page), event, payload)
  }
  throw Error('Unknown action')
}
