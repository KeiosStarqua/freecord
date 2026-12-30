import { AvatarBadge } from '@freecord/ui/freecord/shell'
import { useAct } from '@freecord/ui/freecord/primitives'
import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'
import { avatarIndexFor, contactFor, isOnlineContact, shortKey, unreadCount } from './model.ts'

function DmRow({
  peer,
  name,
  preview,
  online,
  unread,
  active,
  avatarIndex,
}: {
  peer: string
  name: string
  preview: string
  online: boolean
  unread: number
  active: boolean
  avatarIndex: number
}) {
  const bind = useAct()
  return (
    <button
      type="button"
      {...bind('g-open', peer)}
      aria-current={active ? 'page' : undefined}
      className={`flex w-full items-start gap-10 rounded-3xl px-10 py-8 text-left transition-colors ${
        active ? 'bg-tint text-text' : 'text-sub hover:bg-surface hover:text-text'
      }`}
    >
      <AvatarBadge index={avatarIndex} seed={peer} online={online} size={34} edge="border-side" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-6">
          <strong className="min-w-0 flex-1 truncate text-md font-semibold">{name}</strong>
          {unread ? (
            <b className="flex-none rounded-full bg-purple px-6 text-xs font-semibold text-white">{unread}</b>
          ) : null}
        </span>
        {preview ? <small className="mt-1 block truncate">{preview}</small> : null}
      </span>
    </button>
  )
}

export function HomeSide() {
  const c = useController()
  const bind = useAct()
  const g = c.g
  const query = c.dmQuery.trim().toLowerCase()
  const conversations = (g?.conversations || [])
    .filter((conv) => !g?.blocked.has(conv.peer))
    .filter((conv) => {
      if (!query) return true
      return (
        c.homePeerName(conv.peer).toLowerCase().includes(query) ||
        conv.last.toLowerCase().includes(query) ||
        conv.peer.toLowerCase().includes(query)
      )
    })
  const pending = g?.incoming.length || 0

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="brandline">
        <b>Home</b>
        <button
          type="button"
          className="ic"
          title="App preferences"
          aria-label="App preferences"
          {...bind('prefs')}
        >
          <Icon name="Settings" size={17} />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-12 py-12">
        <input
          id="dm-search"
          type="search"
          autoComplete="off"
          aria-label="Find a conversation"
          placeholder="Find a conversation"
          value={c.dmQuery}
          onChange={(e) => c.setDmQuery(e.target.value)}
          className="w-full rounded-2xl border border-border bg-rail px-12 py-9 text-md text-text"
        />
        <button
          type="button"
          {...bind('g-friends')}
          aria-current={!c.gPeer ? 'page' : undefined}
          className={`flex w-full items-center gap-10 rounded-3xl px-10 py-7 text-left text-lg font-medium transition-colors ${
            !c.gPeer ? 'bg-tint text-text' : 'text-sub hover:bg-surface hover:text-text'
          }`}
        >
          <Icon name="Users" size={18} />
          <span className="flex-1">Friends</span>
          {pending ? (
            <b className="min-w-18 flex-none rounded-full bg-red px-6 text-center text-xs font-bold text-white">
              {pending}
            </b>
          ) : null}
        </button>
        <button
          type="button"
          {...bind('discover')}
          className="flex w-full items-center gap-10 rounded-3xl px-10 py-7 text-left text-lg font-medium text-sub transition-colors hover:bg-surface hover:text-text"
        >
          <Icon name="Compass" size={18} />
          <span className="min-w-0 flex-1">
            <span className="block">Discover</span>
            <small className="block truncate text-sm">Public communities</small>
          </span>
        </button>
        <div className="mt-8 flex items-center justify-between pl-10 pr-2">
          <span className="text-xs font-bold uppercase tracking-caps text-sub">Direct Messages</span>
          <button
            type="button"
            {...bind('g-add')}
            title="Add a friend"
            aria-label="Add a friend"
            className="ic h-28 w-28"
          >
            <Icon name="Plus" size={16} />
          </button>
        </div>
        <div id="dm-list-items" className="flex flex-col gap-2">
          {!g && c.gLoading ? (
            <p className="px-10 py-14 text-md text-sub" role="status">
              Loading conversations…
            </p>
          ) : conversations.length ? (
            conversations.map((conv) => {
              const contact = contactFor(g, conv.peer)
              return (
                <DmRow
                  key={conv.peer}
                  peer={conv.peer}
                  name={c.homePeerName(conv.peer)}
                  preview={conv.last.replace(/\s+/g, ' ').slice(0, 100)}
                  online={isOnlineContact(contact)}
                  unread={unreadCount(conv, c.gRead[conv.peer])}
                  active={c.gPeer === conv.peer}
                  avatarIndex={avatarIndexFor(conv.peer)}
                />
              )
            })
          ) : (
            <p className="px-10 py-14 text-md text-sub">
              {query ? 'No conversations match.' : 'No conversations yet.'}
            </p>
          )}
        </div>
        {!c.rooms.length ? (
          <div className="mt-8 flex flex-col gap-8 rounded-3xl border border-border p-12">
            <div>
              <p className="text-md font-semibold text-text">No communities yet</p>
              <p className="mt-2 text-sm text-sub">Browse public communities, join with a code, or create your own.</p>
            </div>
            <div className="mt-2 flex flex-col gap-6">
              <button
                type="button"
                {...bind('discover')}
                className="flex w-full items-center justify-center gap-6 rounded-xl bg-purple px-12 py-8 text-md font-medium text-white hover:bg-accent hover:text-bg"
              >
                <Icon name="Compass" size={15} />
                Discover communities
              </button>
              <button
                type="button"
                {...bind('directory')}
                className="flex w-full items-center justify-center gap-6 rounded-xl border border-border px-12 py-8 text-md font-medium text-sub hover:bg-field hover:text-text"
              >
                <Icon name="Search" size={15} />
                Find by key
              </button>
              <button
                type="button"
                {...bind('join')}
                className="flex w-full items-center justify-center gap-6 rounded-xl border border-border px-12 py-8 text-md font-medium text-sub hover:bg-field hover:text-text"
              >
                <Icon name="UserPlus" size={15} />
                Join with code
              </button>
              <button
                type="button"
                {...bind('new')}
                className="flex w-full items-center justify-center gap-6 rounded-xl border border-border px-12 py-8 text-md font-medium text-sub hover:bg-field hover:text-text"
              >
                <Icon name="Plus" size={15} />
                Create community
              </button>
            </div>
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-10 border-t border-border px-14 py-10">
        <AvatarBadge index={avatarIndexFor(g?.selfKey || '')} seed={g?.selfKey || ''} online={false} size={32} edge="border-side" />
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-md font-semibold">{g?.displayName || 'Your profile'}</strong>
          <small className="block truncate">{g?.selfShort || shortKey(g?.selfKey || '') || '—'}</small>
        </div>
        <button
          type="button"
          className="ic"
          {...bind('g-profile')}
          title="Edit global profile"
          aria-label="Edit global profile"
        >
          <Icon name="Pencil" size={15} />
        </button>
      </div>
    </div>
  )
}
