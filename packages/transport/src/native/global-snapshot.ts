import type { Native } from '../native.ts'
import type { Row, User } from '../types.ts'
import { pub, scope } from '@freecord/crypto'
import { isKey, mid, stamp } from '../helpers.ts'
import { parseReadState } from './read.ts'
import { presenceMap } from './presence-global.ts'

export async function gSnapshot(host: Native): Promise<any> {
  const seed = host.globalKey(), self = pub(seed)
  await host.gEnsure()
  const cs = scope(self, 'contacts'), ms = scope(self, 'mailbox'), ids = scope(self, 'identity')
  const [cd, md, idDoc, rdoc] = await Promise.all([
    host.readAbsent(cs),
    host.readAbsent(ms),
    host.readAbsent(ids),
    host.readAbsent(scope(self, 'read_state')),
  ])
  let profile = { display_name: 'Member', bio: '', created: 0 }
  const ir = idDoc?.rows
    .filter((r) => r.who === self && r.id === 'identity')
    .sort((a, b) => b.rev - a.rev || b.sig.localeCompare(a.sig))[0]
  if (ir) {
    try {
      const x = JSON.parse(ir.data)
      if (x && typeof x.display_name === 'string')
        profile = {
          display_name: x.display_name.slice(0, 64),
          bio: typeof x.bio === 'string' ? x.bio.slice(0, 512) : '',
          created: Number.isSafeInteger(x.created) ? x.created : 0,
        }
    } catch {}
  }
  const mine = new Map<string, { peer: string; state: string; label: string; rev: number; sig: string }>()
  for (const r of cd?.rows || []) {
    if (r.who !== self || typeof r.id !== 'string' || r.id === self) continue
    let x: any
    try {
      x = JSON.parse(r.data)
    } catch {
      continue
    }
    if (!x || x.peer !== r.id || !['requested', 'friend', 'blocked', 'none'].includes(x.state)) continue
    const prev = mine.get(r.id)
    if (!prev || r.rev > prev.rev || (r.rev === prev.rev && r.sig > prev.sig))
      mine.set(r.id, {
        peer: r.id,
        state: x.state,
        label: typeof x.label === 'string' ? x.label.slice(0, 32) : '',
        rev: r.rev,
        sig: r.sig,
      })
  }
  const peerFriend = new Map<string, { t: number; id: string; state: string }>(),
    convs = new Map<string, { peer: string; messages: any[] }>()
  for (const m of host.gDecodeMailbox(seed, self, md)) {
    const { row: r, obj, dir } = m
    if (obj.k === 'friend') {
      const peer = dir === 'in' ? r.who : obj.to
      if (!isKey(peer) || peer === self || !['requested', 'friend', 'blocked', 'none'].includes(obj.state))
        continue
      if (dir === 'in') {
        const prev = peerFriend.get(peer)
        if (!prev || r.t > prev.t || (r.t === prev.t && r.id > prev.id))
          peerFriend.set(peer, { t: r.t, id: r.id, state: obj.state })
      }
      continue
    }
    if (obj.k !== 'msg' || typeof obj.text !== 'string') continue
    const peer = dir === 'in' ? r.who : obj.to
    if (!isKey(peer) || peer === self || (dir === 'in' && obj.to !== self)) continue
    if (!convs.has(peer)) convs.set(peer, { peer, messages: [] })
    convs.get(peer)!.messages.push({
      id: mid(r),
      dir: dir === 'in' ? 'in' : 'out',
      text: obj.text,
      t: stamp(r.t),
      _t: r.t,
      _id: r.id,
    })
  }
  const roomNames = new Map<string, string>()
  if (Object.keys(host.users).length) {
    const rooms = Object.entries(host.users)
    const roomDocs = await Promise.all(
      rooms.map(async ([room, u]: [string, User]) => {
        const ds = scope(room, 'dm'), dd = await host.readAbsent(ds)
        const rows: Array<{ r: Row; x: any }> = []
        for (const r of dd?.rows || []) {
          if (r.op !== 'dm') continue
          let x: any
          try {
            x = host.decode(u, ds, dd!.p, r)
          } catch {
            continue
          }
          if (x && x.global === true && typeof x.text === 'string') rows.push({ r, x })
        }
        return rows.length ? { room, u, rows } : null
      }),
    )
    for (const item of roomDocs) {
      if (!item) continue
      const { room, u, rows } = item
      const md2 = await host.readAbsent(scope(room, 'members'))
      if (!md2) continue
      const mmap = await host.roomMemberMap(room, u, md2)
      const selfKey = pub(u.seed)
      for (const { r, x } of rows) {
        const out = r.who === selfKey
        const otherKey = out ? x.to : r.who
        const peer = mmap.get(otherKey)?.uid
        if (!isKey(peer) || peer === self) continue
        if (!convs.has(peer)) convs.set(peer, { peer, messages: [] })
        const label = mmap.get(out ? otherKey : r.who)?.nickname
        if (label) roomNames.set(peer, label)
        convs.get(peer)!.messages.push({
          id: mid(r),
          dir: out ? 'out' : 'in',
          text: x.text,
          t: stamp(r.t),
          _t: r.t,
          _id: r.id,
        })
      }
    }
  }
  const positive = (s: string): boolean => s === 'requested' || s === 'friend'
  const contacts = [...mine.values()]
    .map(({ peer, state, label }) => {
      const ps = peerFriend.get(peer)?.state || 'none'
      const effective = state === 'blocked' ? 'blocked' : positive(state) && positive(ps) ? 'friend' : state
      return { peer, state: effective, label }
    })
    .sort((a, b) => a.peer.localeCompare(b.peer))
  const incoming = new Set<string>(),
    outgoing = new Set<string>()
  for (const [peer, pf] of peerFriend) {
    const cs2 = mine.get(peer)?.state || 'none'
    if (pf.state === 'blocked' || cs2 === 'blocked') continue
    if (positive(pf.state) && cs2 === 'none') incoming.add(peer)
  }
  for (const [peer, c] of mine) {
    const pf = peerFriend.get(peer)
    if (c.state === 'blocked' || pf?.state === 'blocked') continue
    if (c.state === 'requested' && !pf) outgoing.add(peer)
  }
  const conversations = [...convs.values()]
    .map((c) => {
      c.messages.sort((a, b) => a._t - b._t || a._id.localeCompare(b._id))
      const last = c.messages.at(-1)
      const label = mine.get(c.peer)?.label || roomNames.get(c.peer)
      return {
        peer: c.peer,
        ...(label ? { name: label } : {}),
        last: last.text,
        messages: c.messages.map(({ _t, _id, ...x }) => x),
        _t: last._t,
      }
    })
    .sort((a, b) => b._t - a._t || a.peer.localeCompare(b.peer))
    .map(({ _t, ...c }) => c)
  const online = await presenceMap(
    host,
    contacts.filter((c) => c.state === 'friend').map((c) => c.peer),
  )
  return {
    self: { key: self, short: self.slice(0, 8) },
    profile,
    contacts: contacts.map((c) => ({ ...c, online: online.get(c.peer) === true })),
    conversations,
    requests: { incoming: [...incoming].sort(), outgoing: [...outgoing].sort() },
    read: parseReadState(self, rdoc),
  }
}
