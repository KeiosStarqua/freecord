import { Icon } from '../../shared/Icon.tsx'
import { useAct } from '@freecord/ui/freecord/primitives'
import { useController } from '../../shared/controller-context.tsx'
import { Conversation } from './Conversation.tsx'
import { FriendsHome } from './FriendsHome.tsx'

export function HomeMain() {
  const c = useController()
  const bind = useAct()
  if (!c.g) {
    if (c.gLoading) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-12 px-20 text-center text-sub">
          <div
            className="h-26 w-26 animate-spin rounded-full border-2 border-border border-t-accent"
            aria-hidden="true"
          />
          <p role="status">Loading Home…</p>
        </div>
      )
    }
    return (
      <div className="flex h-full flex-col items-center justify-center gap-12 px-20 text-center text-sub">
        <Icon name="AlertCircle" size={32} />
        <h3 className="text-xl font-semibold text-text">Home is unavailable</h3>
        <p className="max-w-[360px] text-md">{c.gError || 'Could not load your global messages.'}</p>
        <button
          type="button"
          {...bind('g-retry')}
          className="rounded-xl bg-purple px-14 py-9 text-md font-medium text-white hover:bg-accent hover:text-bg"
        >
          Retry
        </button>
      </div>
    )
  }
  return c.gPeer ? <Conversation /> : <FriendsHome />
}
