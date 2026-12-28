import {
  PeopleView,
  RailView,
  SideView,
  TopView,
  type ActiveCall,
  type ChannelItemProps,
  type DmItemProps,
  type MemberRowProps,
  type RailRoom,
  type SideGroup,
} from '@freecord/ui/freecord/shell'
import { avatarIndex, cIcon, hue, nick, role } from '../../view.ts'
import type { FreecordController } from '../controller.ts'

const HUES = [265, 160, 24, 212, 339]
const ROOM_ICONS: Record<string, string> = { 'Orbit Studio': 'Orbit', 'Dev Garden': 'Leaf', 'Night Shift': 'Moon' }
const FALLBACK_ICONS = ['Orbit', 'Leaf', 'Moon', 'Code2', 'Rocket']

export function RailRegion({ controller }: { controller: FreecordController }) {
  const m = controller.m
  if (!m) return null
  const rooms: RailRoom[] = controller.rooms.map((r: any, i: number) => ({
    key: r.owner_key,
    name: r.name,
    icon: ROOM_ICONS[r.name] || FALLBACK_ICONS[i % 5],
    hue: HUES[i % 5],
    chosen: controller.room === r.owner_key,
  }))
  return <RailView rooms={rooms} />
}

function channelItem(c: FreecordController, ch: any): ChannelItemProps {
  const m = c.m
  const live = [...m.sessions.values()].filter(
    (s: any) => s.c === ch.id && Math.abs(Date.now() - s.at) < 90000,
  )
  return {
    id: ch.id,
    name: ch.name,
    icon: cIcon(ch.type),
    active: c.dest === ch.id,
    unread: c.unread(ch.id),
    muted: c.local.mute.includes(ch.id),
    admin: !!m.admin,
    live: live.map((s: any) => ({ hand: !!s.hand, name: nick(m, s.key) })),
  }
}

function dmSidebarProps(c: FreecordController) {
  const m = c.m
  const q = c.dmQuery.trim().toLowerCase()
  const lastAt = new Map<string, number>()
  for (const p of m.dms)
    lastAt.set(p.channel.slice(1), Math.max(lastAt.get(p.channel.slice(1)) || 0, Date.parse(p.timestamp) || 0))
  const list = m.members
    .filter((x: any) => x.verifying_key !== m.self && !c.local.blocked.includes(x.verifying_key))
    .filter(
      (x: any) =>
        !q ||
        nick(m, x.verifying_key).toLowerCase().includes(q) ||
        String(x.member_id || '').toLowerCase().includes(q) ||
        x.verifying_key.toLowerCase().includes(q),
    )
    .sort(
      (a: any, b: any) =>
        (lastAt.get(b.verifying_key) || 0) - (lastAt.get(a.verifying_key) || 0) ||
        nick(m, a.verifying_key).localeCompare(nick(m, b.verifying_key)),
    )
  const items: DmItemProps[] = list.map((x: any) => {
    const k = x.verifying_key
    return {
      id: k,
      name: nick(m, k),
      avatarIndex: avatarIndex(m, k),
      online: c.isOnline(k),
      unread: c.unread('@' + k),
      active: c.mode === 'dm' && c.dest === '@' + k,
    }
  })
  return {
    query: c.dmQuery,
    onQuery: (v: string) => {
      c.dmQuery = v
      c.emit()
    },
    friendsActive: c.mode === 'friends',
    pending: c.pendingCount(),
    items,
    empty: q ? 'No matches.' : 'No members to message yet.',
  }
}

export function SideRegion({ controller }: { controller: FreecordController }) {
  const m = controller.m
  if (!m) return null
  const dm = controller.mode === 'dm' || controller.mode === 'friends' || controller.isDM()
  const groupNames = [...new Set<string>(m.space.channels.map((x: any) => x.group as string))]
  const room = controller.rooms.find((x: any) => x.owner_key === controller.room)
  const name = m.space.name || room?.name || 'Community'
  const groups: SideGroup[] = groupNames.map((g) => {
    const folded = !!controller.local.fold?.includes(g)
    return {
      name: g,
      folded,
      admin: !!m.admin,
      channels: folded ? [] : m.space.channels.filter((x: any) => x.group === g).map((x: any) => channelItem(controller, x)),
    }
  })
  return (
    <SideView
      name={name}
      showBackup={!!controller.native}
      dm={dm}
      dmSidebar={dm ? dmSidebarProps(controller) : null}
      groups={groups}
      statusText={controller.statusText}
      online={controller.online}
      sessionMode={controller.session?.mode ?? ''}
      privateMode={m.config.privacy_mode === 'Private'}
      self={{
        id: m.self,
        name: nick(m, m.self),
        avatarIndex: avatarIndex(m, m.self),
        status: m.statuses.get(m.self)?.status || 'My profile',
      }}
    />
  )
}

export function TopRegion({ controller }: { controller: FreecordController }) {
  if (!controller.m) return null
  if (controller.friendsView) {
    return <TopView friends friendTab={controller.friendTab} pending={controller.pendingCount()} />
  }
  const c = controller.current()
  return (
    <TopView
      friends={false}
      channel={{
        name: c.name,
        topic: c.topic,
        icon: cIcon(c.type),
        muted: controller.local.mute.includes(controller.dest),
      }}
    />
  )
}

function memberRow(c: FreecordController, k: string): MemberRowProps {
  const m = c.m
  const bio = m.statuses.get(k)
  return {
    id: k,
    name: nick(m, k),
    avatarIndex: avatarIndex(m, k),
    hue: hue(m, k),
    owner: k === m.owner,
    active: c.isOnline(k),
    detail: bio?.bio || bio?.status || m.byKey.get(k)?.member_id || '',
  }
}

export function PeopleRegion({ controller }: { controller: FreecordController }) {
  const m = controller.m
  if (!m) return null
  const live = [...m.sessions.values()].filter((s: any) => Math.abs(Date.now() - s.at) < 90000)
  if (controller.friendsView) {
    const byChannel = new Map<string, string[]>()
    for (const s of live as any[]) {
      const list = byChannel.get(s.c) || []
      if (!list.includes(s.key)) list.push(s.key)
      byChannel.set(s.c, list)
    }
    const calls: ActiveCall[] = []
    for (const [cid, keys] of byChannel) {
      const ch = m.space.channels.find((x: any) => x.id === cid)
      if (!ch) continue
      calls.push({
        id: cid,
        name: ch.name,
        icon: cIcon(ch.type),
        users: keys.map((k) => ({ key: k, name: nick(m, k), avatarIndex: avatarIndex(m, k), online: controller.isOnline(k) })),
      })
    }
    const online = m.members
      .filter(
        (x: any) =>
          x.verifying_key !== m.self &&
          !controller.local.blocked.includes(x.verifying_key) &&
          controller.isOnline(x.verifying_key) &&
          !(live as any[]).some((s: any) => s.key === x.verifying_key),
      )
      .map((x: any) => memberRow(controller, x.verifying_key))
    return <PeopleView friends calls={calls} online={online} />
  }
  const nonowners = m.members.filter((x: any) => x.verifying_key !== m.owner)
  const raw: [string, any[]][] = [
    ['Owner', m.members.filter((x: any) => x.verifying_key === m.owner)],
    ...m.space.roles.map((r: any) => [r.name, nonowners.filter((x: any) => role(m, x.verifying_key) === r)] as [string, any[]]),
    ['Members', nonowners.filter((x: any) => !role(m, x.verifying_key))],
  ]
  const sections = raw
    .filter(([, xs]) => xs.length)
    .map(([label, xs]) => ({ label, members: xs.map((x: any) => memberRow(controller, x.verifying_key)) }))
  return <PeopleView friends={false} sections={sections} />
}
