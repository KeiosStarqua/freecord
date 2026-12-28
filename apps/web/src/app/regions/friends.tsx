import { FriendsView, type FriendAction, type FriendRowData, type FriendsBody } from '@freecord/ui/freecord/friends'
import { avatarIndex, hue, nick } from '../../view.ts'
import type { FreecordController } from '../controller.ts'

function row(c: FreecordController, k: string, action: FriendAction): FriendRowData {
  const m = c.m
  const bio = m.statuses.get(k)
  return {
    id: k,
    name: nick(m, k),
    hue: hue(m, k),
    avatarIndex: avatarIndex(m, k),
    online: c.isOnline(k),
    detail: bio?.bio || bio?.status || m.byKey.get(k)?.member_id || '',
    action,
  }
}

function friendsBody(c: FreecordController): FriendsBody {
  const m = c.m
  const q = c.friendSearch.trim().toLowerCase()
  const match = (k: string) =>
    !q ||
    nick(m, k).toLowerCase().includes(q) ||
    String(m.byKey.get(k)?.member_id || '').toLowerCase().includes(q) ||
    k.toLowerCase().includes(q)
  const keys: string[] = m.members
    .filter((x: any) => x.verifying_key !== m.self && !c.local.blocked.includes(x.verifying_key) && match(x.verifying_key))
    .map((x: any) => x.verifying_key)
  if (c.friendTab === 'online' || c.friendTab === 'all') {
    const list = keys.filter((k) => c.relation(k).friends && (c.friendTab === 'all' || c.isOnline(k)))
    const online = c.friendTab === 'online'
    return {
      kind: 'list',
      rows: list.map((k) => row(c, k, { kind: 'message', id: k })),
      emptyIcon: 'Users',
      emptyHead: online
        ? q ? 'No online friends match' : 'No one is online'
        : q ? 'No friends match' : 'No friends yet',
      emptyInfo: q
        ? 'Try another name.'
        : online ? 'When a friend is online, they will show up here.' : 'Send a friend request from the Add Friend tab.',
    }
  }
  if (c.friendTab === 'pending') {
    const incoming = keys.filter((k) => c.relation(k).received && !c.relation(k).sent)
    const outgoing = keys.filter((k) => c.relation(k).sent && !c.relation(k).received)
    return {
      kind: 'pending',
      incoming: incoming.map((k) => row(c, k, { kind: 'accept', id: k })),
      outgoing: outgoing.map((k) => row(c, k, { kind: 'cancel', id: k })),
      emptyHead: q ? 'No pending requests match' : 'No pending requests',
    }
  }
  return {
    kind: 'add',
    searching: !!q,
    rows: keys
      .filter((k) => !c.relation(k).friends)
      .map((k) => {
        const r = c.relation(k)
        return row(c, k, r.received ? { kind: 'accept', id: k } : r.sent ? { kind: 'sent' } : { kind: 'send', id: k })
      }),
  }
}

export function FriendsRegion({ controller }: { controller: FreecordController }) {
  if (!controller.m) return null
  return (
    <FriendsView
      query={controller.friendSearch}
      onQuery={(v) => {
        controller.friendSearch = v
        controller.emit()
      }}
      body={friendsBody(controller)}
    />
  )
}
