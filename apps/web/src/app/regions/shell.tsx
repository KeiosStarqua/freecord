import {
  PeopleSkeleton,
  PeopleView,
  RailView,
  SideSkeleton,
  SideView,
  TopSkeleton,
  TopView,
  type ChannelItemProps,
  type MemberRowProps,
  type RailRoom,
  type SideGroup,
} from '@freecord/ui/freecord/shell'
import { avatarIndex, cIcon, hue, nick, role } from '../../view.ts'
import type { FreecordController } from '../controller.ts'

export function RailRegion({ controller }: { controller: FreecordController }) {
  const rooms: RailRoom[] = controller.rooms.map((r: any) => ({
    key: r.owner_key,
    name: r.name,
    chosen: !controller.home && !controller.discover && !controller.about && controller.room === r.owner_key,
  }))
  return (
    <RailView
      rooms={rooms}
      discover={!!controller.discover}
      about={!!controller.about}
      homeUnread={controller.homeUnread()}
    />
  )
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
    active: !c.home && c.dest === ch.id,
    unread: c.unread(ch.id),
    muted: c.local.mute.includes(ch.id),
    admin: !!m.admin,
    live: live.map((s: any) => ({ hand: !!s.hand, name: nick(m, s.key) })),
  }
}

export function SideRegion({ controller }: { controller: FreecordController }) {
  const m = controller.m
  if (!m) {
    if (controller.screen?.kind !== 'loading') return null
    const room = controller.rooms.find((x: any) => x.owner_key === controller.room)
    return <SideSkeleton name={room?.name || 'Community'} />
  }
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
      canSettings={!!m.admin}
      canModeration={!!m.admin || !!m.space.deputies?.includes(m.self)}
      dm={false}
      dmSidebar={null}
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
  if (!controller.m) return controller.screen?.kind === 'loading' ? <TopSkeleton /> : null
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
      debug={controller.pref.debug ? { open: controller.debugOpen } : null}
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
  if (!m) return controller.screen?.kind === 'loading' ? <PeopleSkeleton /> : null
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
