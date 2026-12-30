import { dec, enc } from '@freecord/crypto/codec'
import { b64, pub, raw, scope, secret, sign, verify } from '@freecord/crypto'
import { check, isKey, str, validNick } from '../helpers.ts'
import type { Native } from '../native.ts'
import type { Scope, User } from '../types.ts'
import { roomMutation } from './actions.ts'

export async function dispatch(host: Native, op: string, p: any): Promise<any> {
  if (op === 'delivery') {
    const u = host.users[p.room]
    check(u, 'Unknown community')
    // Mark journaled+indexed records available when both contracts are
    // currently readable; this is local verification, not a replication SLA.
    for (const rec of host.outbox?.values() || []) {
      if (rec.room !== p.room || rec.state !== 'indexed') continue
      try {
        const j = rec.journal_scope ? await host.peekDoc(rec.journal_scope.split('/') as Scope) : null
        const i = rec.index_scope ? await host.peekDoc(rec.index_scope.split('/') as Scope) : null
        if (j && i) { rec.state = 'available'; host.outboxPut(rec) }
      } catch {}
    }
    return { items: host.outboxList(p.room) }
  }
  if (op === 'retry') return host.retryOutbox(p.room)
  if (['retention-manifest', 'retention-verify', 'retention-repair', 'history'].includes(op)) {
    const { room } = p
    check(isKey(room) && Object.hasOwn(host.users, room), 'Unknown community')
    const u = host.users[room]
    if (op === 'retention-manifest') return host.retentionManifest(room, u, Number(p.replication) || 2)
    if (op === 'retention-verify') return host.retentionVerify(room, u, Number(p.providers) || 1)
    if (op === 'retention-repair') return host.retentionRepair(room, u)
    return host.loadHistory(room, u, p)
  }
  if (['preserve-status', 'preserve-enable', 'preserve-disable', 'preserve-refresh'].includes(op)) {
    const { room } = p
    check(isKey(room) && Object.hasOwn(host.users, room), 'Unknown community')
    const u = host.users[room]
    if (op === 'preserve-status') return host.preserveStatus(room, u)
    if (op === 'preserve-enable') return host.preserveEnable(room, u, p.channels)
    if (op === 'preserve-disable') return host.preserveDisable(room, u)
    return host.preserveRefresh(room, u)
  }
  if (op === 'discover-list') return host.discoverList()
  if (op === 'discover-info') return host.discoverInfo(p)
  if (op === 'discover-set') return host.discoverSet(p)
  if (op === 'join-public') return host.joinPublic(p)
  if (op === 'rooms') return host.rooms()
  if (op === 'g-init') return host.gInit(p)
  if (op === 'g-snapshot') return host.gSnapshot()
  if (op === 'g-mark-read') return host.gMarkRead(p)
  if (op === 'g-presence') return host.gPresence(p)
  if (op === 'g-send') return host.gSend(p)
  if (op === 'g-contact') return host.gContact(p)
  if (op === 'g-profile') return host.gProfile(p)
  if (op === 'g-lookup') return host.gLookup(p)
  if (op === 'create') return host.create(p)
  if (op === 'accept') return host.accept(p)
  if (op === 'lookup') {
    check(isKey(p.owner))
    const s = scope(p.owner, 'listing'), d = await host.read(s, true)
    const info = JSON.parse(d.rows[0]?.data || '{}')
    check(info.listed, 'This community is not listed.')
    return { name: String(info.name), open: !!info.open, description: String(info.description || '') }
  }
  if (op === 'apply') {
    check(isKey(p.owner))
    const s = scope(p.owner, 'requests'), d = await host.read(s)
    const user = { seed: secret() }
    const nick = validNick(p.nick)
    const entry = host.encode(user, s, d.p, 'apply', 'apply', { name: nick, note: str(p.note, 320) }, { to: p.owner })
    await host.update(s, { p: d.p, rows: [entry] })
    return { receipt: 'FCA2.' + b64(enc([p.owner, user.seed, nick])) }
  }
  if (op === 'claim') {
    const receipt = str(p.receipt, 2048)
    check(receipt.startsWith('FCA2.'), 'Expected your private application receipt')
    const [room, seed, name] = dec(raw(receipt.slice(5))), nick = validNick(name)
    check(isKey(room) && isKey(seed) && !Object.hasOwn(host.users, room), 'Invalid or already joined community')
    const who = pub(seed), s = scope(room, 'admissions'), d = await host.read(s, true)
    const r = d.rows.find((x) => x.id === who && x.who === room)
    check(r, 'No decision yet. Keep your receipt and check again later.')
    const decision = host.decode({ seed }, s, d.p, r)
    check(decision?.allow, 'Application declined')
    const { epoch, key, grant } = decision
    check(verify(room, ['admit', room, who], grant) && isKey(key), 'Invalid approval')
    const u: User = { seed, nick, auth: [who, grant, sign(seed, ['join', room, who])], epoch, keys: { [epoch]: key }, past: {}, public: !!decision.public }
    await host.layout(room, u)
    await host.putEntry(u, scope(room, 'members'), 'profile', { k: 'profile', nickname: nick, status: 'Available', bio: '', ...host.linkFor(room, who) }, 'profile')
    host.users[room] = u; host.persist()
    return { room }
  }
  const { room } = p
  check(isKey(room) && Object.hasOwn(host.users, room), 'Unknown community')
  const u = host.users[room], self = pub(u.seed)
  if (op === 'snapshot') return host.snapshot(room, u)
  if (op === 'invite') return host.invite(room, u)
  if (op === 'leave') {
    check(self !== room, 'An owner must keep their identity.')
    delete host.users[room]; host.persist(); return {}
  }
  return roomMutation(host, room, u, op, p)
}
