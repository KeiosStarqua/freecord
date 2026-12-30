import { useAct } from '@freecord/ui/freecord/primitives'
import { CommunityAvatar } from '@freecord/ui/freecord/avatar'
import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'

/** #side content for the Discover page: Home link, active "Servers" row, owned communities, and a help card. */
export function DiscoverSide() {
  const c = useController()
  const bind = useAct()
  const entries = Array.isArray(c.discoverEntries) ? c.discoverEntries : []
  const known = c.discoverLoaded && !c.discoverError
  const owned = (Array.isArray(c.rooms) ? c.rooms : []).filter((r: any) => r.owner)
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="brandline">
        <b>Discover</b>
        <button type="button" className="ic" title="App preferences" aria-label="App preferences" {...bind('prefs')}>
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
        <div className="mt-auto flex flex-col gap-12">
          {owned.length ? (
            <section
              aria-label="Your communities"
              className="flex flex-col gap-8 rounded-3xl border border-border p-12"
            >
              <p className="text-md font-semibold text-text">Your communities</p>
              <div className="flex flex-col gap-10">
                {owned.map((r: any) => {
                  const isPublic = known && entries.some((e: any) => e.owner === r.owner_key)
                  const label = isPublic ? 'Edit listing' : known ? 'Make public' : 'Manage listing'
                  return (
                    <div key={r.owner_key} data-owner={r.owner_key} className="flex flex-col gap-6">
                      <div className="flex items-center gap-8">
                        <CommunityAvatar seed={r.owner_key} size={28} className="rounded-xl" />
                        <span className="min-w-0 flex-1 truncate text-md font-medium text-text">{r.name}</span>
                      </div>
                      <div className="flex items-center justify-between gap-8">
                        {known ? (
                          <span
                            className={`rounded-full px-10 py-2 text-xs font-semibold ${
                              isPublic ? 'bg-green text-bg' : 'bg-field text-sub'
                            }`}
                          >
                            {isPublic ? 'Public' : 'Private'}
                          </span>
                        ) : (
                          <span className="text-sm text-sub">Checking…</span>
                        )}
                        <button
                          type="button"
                          {...bind('discover-publish', r.owner_key)}
                          className={`rounded-lg px-10 py-6 text-sm font-medium transition-colors ${
                            isPublic
                              ? 'border border-border text-body hover:bg-field hover:text-text'
                              : 'bg-purple text-white hover:bg-accent hover:text-bg'
                          }`}
                        >
                          {label}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ) : null}
          <div className="flex flex-col gap-8 rounded-3xl border border-border p-12">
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
    </div>
  )
}
