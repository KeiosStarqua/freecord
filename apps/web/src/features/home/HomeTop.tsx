import { AvatarBadge } from '@freecord/ui/freecord/shell'
import { useAct } from '@freecord/ui/freecord/primitives'
import { Icon } from '../../shared/Icon.tsx'
import { DebugToggle } from '../../shared/DebugToggle.tsx'
import { useController } from '../../shared/controller-context.tsx'
import { avatarIndexFor, type HomeTab } from './model.ts'

const TABS: { id: HomeTab; label: string }[] = [
  { id: 'online', label: 'Online' },
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'add', label: 'Add Friend' },
]

export function HomeTop() {
  const c = useController()
  const bind = useAct()
  const g = c.g
  if (c.gPeer) {
    const name = c.homePeerName(c.gPeer)
    const contact = g?.contacts.find((x) => x.peer === c.gPeer)
    return (
      <>
        <button
          type="button"
          className="ic mobile"
          {...bind('mobile')}
          title="Navigation"
          aria-label="Navigation"
        >
          <Icon name="Menu" size={18} />
        </button>
        <button
          type="button"
          className="ic"
          {...bind('g-friends')}
          title="Back to Friends"
          aria-label="Back to Friends"
        >
          <Icon name="ArrowLeft" size={18} />
        </button>
        <AvatarBadge index={avatarIndexFor(c.gPeer)} seed={c.gPeer} online={!!contact?.online} size={26} edge="border-side" />
        <div className="title">
          <h2>{name}</h2>
        </div>
        <DebugToggle className="ml-auto" />
      </>
    )
  }
  const pending = g?.incoming.length || 0
  return (
    <>
      <button type="button" className="ic mobile" {...bind('mobile')} title="Navigation" aria-label="Navigation">
        <Icon name="Menu" size={18} />
      </button>
      <div className="title">
        <Icon name="Users" size={23} />
        <h2>Friends</h2>
      </div>
      <div
        role="tablist"
        aria-label="Friends"
        className="ml-14 flex min-w-0 flex-1 items-center gap-6 overflow-x-auto"
      >
        {TABS.map((tab) => {
          const active = c.friendTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              {...bind('friend-tab', tab.id)}
              className={`flex flex-none items-center gap-6 rounded-2xl px-12 py-6 text-lg font-medium transition-colors ${
                active ? 'bg-tint text-text' : 'text-sub hover:bg-surface hover:text-text'
              }`}
            >
              {tab.label}
              {tab.id === 'pending' && pending ? (
                <b className="rounded-full bg-red px-6 text-xs font-bold text-white">{pending}</b>
              ) : null}
            </button>
          )
        })}
      </div>
      <DebugToggle />
    </>
  )
}
