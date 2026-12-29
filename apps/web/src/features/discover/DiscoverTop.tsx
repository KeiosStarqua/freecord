import { IconButton } from '@freecord/ui/freecord/primitives'
import { Icon } from '../../shared/Icon.tsx'
import { DebugToggle } from '../../shared/DebugToggle.tsx'
import { useController } from '../../shared/controller-context.tsx'

/** #top content for the Discover page: title, search box and refresh. */
export function DiscoverTop() {
  const c = useController()
  return (
    <>
      <IconButton act="mobile" icon="Menu" label="Navigation" className="mobile" />
      <div className="title">
        <Icon name="Compass" size={23} />
        <h2>Discover</h2>
      </div>
      <div className="ml-14 flex min-w-0 flex-1 items-center">
        <input
          id="discover-search"
          type="search"
          autoComplete="off"
          aria-label="Search public communities"
          placeholder="Search communities"
          value={c.discoverQuery}
          onChange={(e) => c.setDiscoverQuery(e.target.value)}
          className="w-full max-w-[380px] rounded-2xl border border-border bg-rail px-12 py-9 text-md text-text"
        />
      </div>
      <div className="toolbar">
        <DebugToggle />
        <IconButton act="discover-refresh" icon="RefreshCw" label="Refresh Discover" />
      </div>
    </>
  )
}
