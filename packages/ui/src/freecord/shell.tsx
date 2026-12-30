import { Fragment } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { ActionButton, Empty, Icon, IconButton, useAct } from './primitives'
import { Avatar, CommunityAvatar } from './avatar'
import { face } from './avatar-art'

/** Avatar circle with face art and optional online dot (non-interactive badge). */
export function AvatarBadge({
  index,
  seed,
  online,
  size = 32,
  edge = 'border-side',
}: {
  index: number
  seed: string
  online: boolean
  size?: number
  edge?: string
}) {
  return (
    <span className="relative flex-none" style={{ width: `${size}px`, height: `${size}px` }}>
      <span
        className="block h-full w-full overflow-hidden rounded-full"
        dangerouslySetInnerHTML={{ __html: face(index, seed) }}
      />
      {online ? (
        <span className={`absolute bottom-0 right-0 h-10 w-10 rounded-full border-2 ${edge} bg-green`} aria-label="Online" />
      ) : null}
    </span>
  )
}

export interface RailRoom {
  key: string
  name: string
  chosen: boolean
}

export function RailView({
  rooms,
  discover = false,
  about = false,
  homeUnread = 0,
}: {
  rooms: RailRoom[]
  discover?: boolean
  about?: boolean
  homeUnread?: number
}) {
  const bind = useAct()
  return (
    <>
      <button
        {...bind('home')}
        title="Home"
        aria-label={homeUnread ? `Home, ${homeUnread} unread messages` : 'Home'}
        className="brand relative"
      >
        <img src="/logo.svg" width="42" />
        {homeUnread ? (
          <span
            aria-hidden="true"
            className="absolute -right-4 -top-4 min-w-18 rounded-full bg-red px-4 text-center text-xs font-bold text-white"
          >
            {homeUnread > 99 ? '99+' : homeUnread}
          </span>
        ) : null}
      </button>
      <hr />
      {rooms.map((r) => (
        <button
          key={r.key}
          className={`server ${r.chosen ? 'chosen' : ''}`}
          title={r.name}
          aria-label={r.name}
          {...bind('room', r.key)}
        >
          <CommunityAvatar seed={r.key} size={44} style={{ borderRadius: 15 }} />
        </button>
      ))}
      <IconButton act="add-room" icon="Plus" label="Add a community" className="server add" size={23} />
      <IconButton
        act="discover"
        icon="Compass"
        label="Discover communities"
        className={`server discover${discover ? ' chosen' : ''}`}
        style={{ '--h': '212' } as CSSProperties}
        size={22}
      />
      <div className="spacer" />
      <IconButton
        act="about-page"
        icon="Info"
        label="About Freecord"
        className={`peer${about ? ' selected' : ''}`}
        size={21}
      />
    </>
  )
}

export interface ChannelLive {
  hand: boolean
  name: string
}

export interface ChannelItemProps {
  id: string
  name: string
  icon: string
  active: boolean
  unread: number
  muted: boolean
  admin: boolean
  live: ChannelLive[]
}

export function ChannelItem({ id, name, icon, active, unread, muted, admin, live }: ChannelItemProps) {
  const bind = useAct()
  return (
    <>
      <div className={`channel ${active ? 'active' : ''}`}>
        <button {...bind('channel', id)}>
          <Icon name={icon} size={18} />
          <span>{name}</span>
          {unread ? <b>{unread}</b> : muted ? <Icon name="BellOff" size={14} /> : null}
        </button>
        {admin ? <IconButton act="change-channel" icon="Settings" label="Edit channel" id={id} size={15} /> : null}
      </div>
      {live.map((s, i) => (
        <small key={i} className="live">
          {s.hand ? '✋ ' : '● '}
          {s.name}
        </small>
      ))}
    </>
  )
}

export interface MemberRowProps {
  id: string
  name: string
  avatarIndex: number
  hue: string
  owner: boolean
  active: boolean
  detail: string
}

export function MemberRow({ id, name, avatarIndex, hue, owner, active, detail }: MemberRowProps) {
  const bind = useAct()
  return (
    <div className="person">
      <Avatar id={id} name={name} index={avatarIndex} size={36} />
      <button className="name" {...bind('person', id)}>
        <strong style={{ color: hue }}>
          {name}
          {owner ? <Icon name="Crown" size={14} /> : null}
        </strong>
        <small>
          {active ? '● Online · ' : null}
          {detail}
        </small>
      </button>
    </div>
  )
}

export interface DmItemProps {
  id: string
  name: string
  avatarIndex: number
  online: boolean
  unread: number
  active: boolean
}

export function DmItem({ id, name, avatarIndex, online, unread, active }: DmItemProps) {
  const bind = useAct()
  return (
    <button
      className={`flex w-full items-center gap-10 rounded-3xl px-10 py-7 text-left ${active ? 'bg-tint text-text' : 'text-sub hover:bg-surface hover:text-text'}`}
      {...bind('dm', id)}
    >
      <AvatarBadge index={avatarIndex} seed={id} online={online} size={32} />
      <span className="min-w-0 flex-1 truncate text-lg font-medium">{name}</span>
      {unread ? <b className="rounded-full bg-purple px-6 text-xs font-semibold text-white">{unread}</b> : null}
    </button>
  )
}

export interface DmSidebarProps {
  query: string
  friendsActive: boolean
  pending: number
  items: DmItemProps[]
  empty: string
  onQuery: (value: string) => void
}

export function DmSidebar({ query, friendsActive, pending, items, empty, onQuery }: DmSidebarProps) {
  const bind = useAct()
  return (
    <div className="flex flex-col gap-8">
      <input
        id="dm-search"
        type="search"
        autoComplete="off"
        aria-label="Find or start a conversation"
        placeholder="Find or start a conversation"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        className="w-full rounded-2xl border border-border bg-rail px-12 py-9 text-md text-text"
      />
      <button
        {...bind('friends')}
        className={`flex w-full items-center gap-10 rounded-3xl px-10 py-7 text-left text-lg font-medium ${friendsActive ? 'bg-tint text-text' : 'text-sub hover:bg-surface hover:text-text'}`}
      >
        <Icon name="Users" size={18} />
        <span className="flex-1">Friends</span>
        {pending ? (
          <b className="min-w-18 rounded-full bg-red px-6 text-center text-xs font-bold text-white">{pending}</b>
        ) : null}
      </button>
      <div className="mt-8 flex items-center justify-between pl-10 pr-2">
        <span className="text-xs font-bold uppercase tracking-caps text-sub">Direct Messages</span>
        <IconButton act="new-dm" icon="Plus" label="Start a conversation" size={16} />
      </div>
      <div id="dm-list-items" className="flex flex-col gap-2">
        {items.length ? items.map((x) => <DmItem key={x.id} {...x} />) : <p className="px-10 py-14 text-md text-sub">{empty}</p>}
      </div>
    </div>
  )
}

export interface SideGroup {
  name: string
  folded: boolean
  admin: boolean
  channels: ChannelItemProps[]
}

export interface SideViewProps {
  name: string
  showBackup: boolean
  canSettings?: boolean
  canModeration?: boolean
  dm: boolean
  dmSidebar: DmSidebarProps | null
  groups: SideGroup[]
  statusText: string
  online: boolean
  sessionMode: string
  privateMode: boolean
  self: { id: string; name: string; avatarIndex: number; status: string }
}

export function SideView({ name, showBackup, canSettings = false, canModeration = false, dm, dmSidebar, groups, statusText, online, sessionMode, privateMode, self }: SideViewProps) {
  const bind = useAct()
  const status = statusText || (online ? 'Freenet · ' + sessionMode : 'Disconnected')
  return (
    <>
      <div className="brandline">
        <b>Freecord</b>
        <IconButton act="inbox" icon="Inbox" label="Inbox" />
        <IconButton act="prefs" icon="Settings" label="App preferences" />
      </div>
      <div className="navscroll">
        {canSettings ? (
          <button
            className="hero relative"
            {...bind('settings')}
            title="Community settings"
            aria-label="Community settings"
          >
            <span className="absolute right-8 top-8 z-10 flex w-auto items-center gap-5 rounded-lg border border-border bg-side/90 px-8 py-5 text-sm font-medium text-body">
              <Icon name="SlidersHorizontal" size={13} />
              Community settings
            </span>
            <span>
              {name} <Icon name="SlidersHorizontal" size={17} />
            </span>
          </button>
        ) : (
          <div className="hero">
            <span>{name}</span>
          </div>
        )}
        {showBackup ? <ActionButton act="backup" label="Save identity before closing" icon="KeyRound" className="wide" /> : null}
        <div className="shorts">
          {!canSettings ? <ActionButton act="rules" label="Community rules" icon="BookOpen" className="" /> : null}
          {!canSettings && canModeration ? (
            <ActionButton act="moderation" label="Moderation queue" icon="EyeOff" className="" />
          ) : null}
          <ActionButton act="invite" label="Invite people" icon="UserRoundPlus" className="" />
          <ActionButton act="events" label="Events" icon="CalendarDays" className="" />
          {!canSettings ? (
            <ActionButton act="leave" label="Leave community" icon="LogOut" className="danger" />
          ) : null}
        </div>
        {dm ? (
          dmSidebar ? <DmSidebar {...dmSidebar} /> : null
        ) : (
          groups.map((g) => (
            <Fragment key={g.name}>
              <div className="cap">
                <button {...bind('fold', g.name)}>
                  <Icon name={g.folded ? 'ChevronRight' : 'ChevronDown'} size={13} />
                  {g.name}
                </button>
                {g.admin ? <IconButton act="new-channel" icon="Plus" label="Add channel" id={g.name} size={16} /> : null}
              </div>
              {g.folded ? null : g.channels.map((c) => <ChannelItem key={c.id} {...c} />)}
            </Fragment>
          ))
        )}
      </div>
      <button className="status" {...bind('about')}>
        <Icon name="Network" size={15} />
        <span id="status">{status}</span>
        <Icon name={privateMode ? 'Lock' : 'Globe'} size={13} />
      </button>
      <div className="me">
        <Avatar id={self.id} name={self.name} index={self.avatarIndex} size={35} />
        <button className="name" {...bind('profile')}>
          <strong>{self.name}</strong>
          <small>{self.status}</small>
        </button>
        <IconButton act="profile" icon="Pencil" label="Edit profile" />
      </div>
    </>
  )
}

function Skeleton({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block animate-pulse rounded-full bg-field motion-reduce:animate-none ${className}`}
    />
  )
}

export function SideSkeleton({ name }: { name: string }) {
  return (
    <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col">
      <div className="brandline">
        <b>Freecord</b>
        <Skeleton className="h-26 w-26 rounded-lg" />
        <Skeleton className="h-26 w-26 rounded-lg" />
      </div>
      <div className="navscroll">
        <div className="hero">
          <span>{name}</span>
        </div>
        <div className="cap">
          <Skeleton className="h-10 w-1/3" />
        </div>
        <div className="flex flex-col gap-2">
          {['w-4/5', 'w-2/3', 'w-3/4', 'w-1/2', 'w-3/5'].map((w) => (
            <div key={w} className="flex items-center gap-10 px-10 py-7">
              <Skeleton className="h-18 w-18 shrink-0 rounded-lg" />
              <Skeleton className={`h-10 ${w}`} />
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-8 border-t border-border px-16 py-10">
        <Skeleton className="h-10 w-1/2" />
      </div>
      <div className="me">
        <Skeleton className="h-36 w-36 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <Skeleton className="h-10 w-2/5" />
          <Skeleton className="h-10 w-1/4" />
        </div>
      </div>
    </div>
  )
}

export function TopSkeleton() {
  return (
    <div aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-12 overflow-hidden">
      <Skeleton className="h-20 w-20 shrink-0 rounded-lg" />
      <Skeleton className="h-10 w-1/4" />
      <Skeleton className="h-10 w-1/3" />
      <div className="ml-auto flex shrink-0 items-center gap-8">
        <Skeleton className="h-26 w-26 rounded-lg" />
        <Skeleton className="h-26 w-26 rounded-lg" />
        <Skeleton className="h-26 w-28 rounded-lg" />
      </div>
    </div>
  )
}

export function PeopleSkeleton() {
  return (
    <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col">
      <header>
        <Skeleton className="h-10 w-1/3" />
      </header>
      <div className="roster flex flex-col gap-6">
        <div className="cap">
          <Skeleton className="h-10 w-1/4" />
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="person">
            <Skeleton className="h-36 w-36 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-5">
              <Skeleton className="h-10 w-2/5" />
              <Skeleton className="h-10 w-3/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export type FriendTab = 'online' | 'all' | 'pending' | 'add'

export type TopViewProps =
  | { friends: true; friendTab: FriendTab; pending: number }
  | {
      friends: false
      channel: { name: string; topic: string; icon: string; muted: boolean }
      debug?: { open: boolean } | null
    }

export function TopView(props: TopViewProps) {
  const bind = useAct()
  if (props.friends) {
    const { friendTab, pending } = props
    const tab = (id: FriendTab, label: string, extra?: ReactNode) => (
      <button
        key={id}
        {...bind('friend-tab', id)}
        className={`flex items-center gap-6 rounded-2xl px-12 py-6 text-lg font-medium ${friendTab === id ? 'bg-field text-text' : 'text-sub hover:bg-surface hover:text-text'}`}
      >
        {label}
        {extra}
      </button>
    )
    return (
      <>
        <IconButton act="mobile" icon="Menu" label="Channels" className="mobile" />
        <div className="title">
          <Icon name="Users" size={23} />
          <h2>Friends</h2>
        </div>
        <div className="ml-14 flex min-w-0 flex-1 items-center gap-6 overflow-x-auto">
          {tab('online', 'Online')}
          {tab('all', 'All')}
          {tab(
            'pending',
            'Pending',
            pending ? <b className="rounded-full bg-red px-6 text-xs font-bold text-white">{pending}</b> : null,
          )}
          {tab('add', 'Add Friend')}
        </div>
        <div className="toolbar">
          <IconButton act="people" icon="Users" label="Active Now" className="members-btn" />
        </div>
      </>
    )
  }
  const { channel } = props
  const debug = props.debug
  return (
    <>
      <IconButton act="mobile" icon="Menu" label="Channels" className="mobile" />
      <div className="title">
        <Icon name={channel.icon} size={23} />
        <h2>{channel.name}</h2>
      </div>
      <span className="topic">{channel.topic}</span>
      <div className="toolbar">
        <IconButton act="mute" icon={channel.muted ? 'BellOff' : 'Bell'} label="Channel notifications" />
        <IconButton act="pins" icon="Pin" label="Pinned messages" />
        <IconButton act="saved" icon="Bookmark" label="Saved messages" />
        <IconButton act="people" icon="Users" label="Members" className="members-btn" />
        <button className="search" {...bind('search')}>
          <Icon name="Search" size={16} />
          <span>Search</span>
          <kbd>⌘ K</kbd>
        </button>
        {debug ? (
          <IconButton
            act="debug-panel"
            icon="Bug"
            label="Debug details"
            aria-pressed={debug.open}
            className={debug.open ? 'bg-tint text-highlight' : ''}
          />
        ) : null}
      </div>
    </>
  )
}

export interface ActiveCall {
  id: string
  name: string
  icon: string
  users: { key: string; name: string; avatarIndex: number; online: boolean }[]
}

export type PeopleViewProps =
  | { friends: true; calls: ActiveCall[]; online: MemberRowProps[] }
  | { friends: false; sections: { label: string; members: MemberRowProps[] }[] }

export function PeopleView(props: PeopleViewProps) {
  if (props.friends) {
    const { calls, online } = props
    return (
      <>
        <header>
          <h3>Active Now</h3>
        </header>
        <div className="roster flex flex-col gap-8">
          {calls.map((c) => (
            <div key={c.id} className="rounded-4xl border border-border bg-surface p-12">
              <div className="flex items-center gap-8 text-md font-semibold text-text">
                <Icon name={c.icon} size={16} />
                <span className="truncate">{c.name}</span>
              </div>
              <small className="mt-4 block text-xs text-green">● Voice · {c.users.length} active</small>
              <div className="mt-8 flex flex-col gap-6">
                {c.users.map((u) => (
                  <div key={u.key} className="flex items-center gap-8">
                    <AvatarBadge index={u.avatarIndex} seed={u.key} online={u.online} size={24} edge="border-surface" />
                    <span className="truncate text-md text-body">{u.name}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {online.length ? (
            <>
              <div className="cap">Online · {online.length}</div>
              {online.map((x) => (
                <MemberRow key={x.id} {...x} />
              ))}
            </>
          ) : null}
          {!calls.length && !online.length ? (
            <Empty icon="Activity" head="Quiet for now" info="Online friends and active voice calls show up here." />
          ) : null}
        </div>
      </>
    )
  }
  const total = props.sections.reduce((n, s) => n + s.members.length, 0)
  return (
    <>
      <header>
        <h3>
          Members <span>{total}</span>
        </h3>
        <IconButton act="invite" icon="UserPlus" label="Create invite" />
      </header>
      <div className="roster">
        {props.sections.map((s) => (
          <Fragment key={s.label}>
            <div className="cap">
              {s.label} · {s.members.length}
            </div>
            {s.members.map((x) => (
              <MemberRow key={x.id} {...x} />
            ))}
          </Fragment>
        ))}
      </div>
    </>
  )
}
