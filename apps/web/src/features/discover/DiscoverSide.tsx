import { useAct } from '@freecord/ui/freecord/primitives'
import { Icon } from '../../shared/Icon.tsx'

/** #side content for the Discover page: Home link, active "Servers" row, and a help card. */
export function DiscoverSide() {
  const bind = useAct()
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="brandline">
        <b>Discover</b>
        <button type="button" className="ic" title="Preferences" aria-label="Preferences" {...bind('prefs')}>
          <Icon name="Settings" size={17} />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-12 py-12">
        <div
          aria-current="page"
          className="flex w-full flex-col rounded-3xl bg-tint px-10 py-9 text-left"
        >
          <span className="flex items-center gap-10 text-lg font-medium text-text">
            <Icon name="Compass" size={18} />
            Servers
          </span>
          <small className="mt-2 pl-28 text-sm text-body">Public communities anyone can join.</small>
        </div>
        <button
          type="button"
          {...bind('home')}
          className="flex w-full items-center gap-10 rounded-3xl px-10 py-7 text-left text-lg font-medium text-sub transition-colors hover:bg-surface hover:text-text"
        >
          <Icon name="Users" size={18} />
          <span className="flex-1">Friends &amp; DMs</span>
        </button>
        <div className="mt-auto flex flex-col gap-8 rounded-3xl border border-border p-12">
          <p className="text-md font-semibold text-text">Join a public community</p>
          <p className="text-sm text-sub">
            Anyone can join instantly — no approval needed. Want your own? Create a community and
            make it public.
          </p>
          <button
            type="button"
            {...bind('new')}
            className="flex w-full items-center justify-center gap-6 rounded-xl bg-purple px-12 py-8 text-md font-medium text-white hover:bg-accent hover:text-bg"
          >
            <Icon name="Plus" size={15} />
            Create a community
          </button>
        </div>
      </div>
    </div>
  )
}
