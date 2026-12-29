import { useAct } from '@freecord/ui/freecord/primitives'
import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'
import {
  DISCOVER_CATEGORIES,
  DISCOVER_CATEGORY_LABELS,
  categoryLabel,
  selectDiscoverEntries,
  type DiscoverCategory,
  type DiscoverEntry,
} from './model.ts'

const TABS: { id: DiscoverCategory | 'home'; label: string }[] = [
  { id: 'home', label: 'Home' },
  ...DISCOVER_CATEGORIES.map((c) => ({ id: c as DiscoverCategory, label: DISCOVER_CATEGORY_LABELS[c] })),
]

// Category -> banner gradient (token colors only). bg-linear-to-r is applied on the strip.
const BANNER: Record<DiscoverCategory, string> = {
  gaming: 'from-purple to-tint',
  music: 'from-red to-surface',
  entertainment: 'from-accent to-tint',
  tech: 'from-green to-surface',
  education: 'from-purple to-surface',
  student: 'from-accent to-surface',
  art: 'from-red to-tint',
  social: 'from-green to-tint',
  sports: 'from-purple to-accent',
  other: 'from-body to-surface',
}

function CategoryTabs() {
  const c = useController()
  const bind = useAct()
  const active = c.discoverCategory || 'home'
  return (
    <div
      role="tablist"
      aria-label="Discover categories"
      className="flex items-center gap-6 overflow-x-auto border-b border-border pb-10"
    >
      {TABS.map((tab) => {
        const selected = active === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            {...bind('discover-category', tab.id)}
            className={`flex-none rounded-full px-12 py-6 text-lg font-medium transition-colors ${
              selected ? 'bg-tint text-text' : 'text-sub hover:bg-surface hover:text-text'
            }`}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

function Hero() {
  return (
    <section
      aria-label="Discover"
      className="mt-20 rounded-4xl bg-linear-to-br from-discover-from via-discover-via to-discover-to px-24 py-24 text-white"
    >
      <h1 className="max-w-[620px] text-display font-bold uppercase leading-display tracking-tight">
        Find your community on Freecord
      </h1>
      <p className="mt-12 max-w-[560px] text-lg text-white/80">
        From gaming, to music, to learning, there's a place for you.
      </p>
    </section>
  )
}

function DiscoverCard({ entry }: { entry: DiscoverEntry }) {
  const c = useController()
  const bind = useAct()
  const category = (DISCOVER_CATEGORIES as readonly string[]).includes(entry.category)
    ? (entry.category as DiscoverCategory)
    : 'other'
  const joined = c.isJoined(entry.owner)
  const joining = !!c.discoverJoining?.[entry.owner]
  const joinAction = bind('discover-join', entry.owner)
  const busy = joining || !!joinAction['data-loading']
  const initial = (entry.name || '?').trim().charAt(0).toUpperCase() || '?'
  const visibleTags = entry.tags.slice(0, 4)
  const extraTags = entry.tags.length - visibleTags.length
  return (
    <article className="flex flex-col overflow-hidden rounded-4xl border border-border bg-surface">
      <div className={`h-80 bg-linear-to-r ${BANNER[category]}`} aria-hidden="true" />
      <div className="-mt-24 flex flex-1 flex-col gap-10 px-16 pb-16">
        <span className="flex h-55 w-55 flex-none items-center justify-center rounded-3xl border-2 border-surface bg-purple text-xl font-bold text-white">
          {initial}
        </span>
        <div className="flex items-center gap-6">
          <span
            className="flex h-18 w-18 flex-none items-center justify-center rounded-full bg-green text-bg"
            title="Public community"
            aria-label="Public community"
          >
            <Icon name="Check" size={11} />
          </span>
          <h3 className="min-w-0 truncate text-xl font-bold text-text">{entry.name}</h3>
        </div>
        <p className="line-clamp-2 text-md text-body">
          {entry.description || 'A public Freecord community.'}
        </p>
        <div className="flex flex-wrap items-center gap-6 text-xs text-sub">
          <span className="flex items-center gap-4">
            <Icon name="Users" size={13} />
            {entry.members.toLocaleString()} members
          </span>
          <span>{categoryLabel(entry.category)}</span>
          {entry.language ? <span className="uppercase">{entry.language}</span> : null}
          {visibleTags.map((t) => (
            <span key={t} className="rounded-full bg-field px-6 py-2 text-xs text-body">
              {t}
            </span>
          ))}
          {extraTags > 0 ? <span>+{extraTags}</span> : null}
        </div>
        <div className="mt-auto pt-4">
          {joined ? (
            <button
              type="button"
              {...bind('room', entry.owner)}
              className="w-full rounded-xl bg-purple px-12 py-8 text-md font-medium text-white hover:bg-accent hover:text-bg"
            >
              Open community
            </button>
          ) : (
            <button
              type="button"
              {...joinAction}
              {...(busy ? { 'data-loading': true, 'aria-busy': true } : {})}
              disabled={joining}
              className="w-full rounded-xl bg-purple px-12 py-8 text-md font-medium text-white hover:bg-accent hover:text-bg"
            >
              Join community
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

function Skeleton() {
  return (
    <div className="mt-12 grid grid-cols-1 compact:grid-cols-2 wide:grid-cols-3 gap-16" role="status">
      <span className="sr-only">Loading public communities…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col overflow-hidden rounded-4xl border border-border bg-surface">
          <div className="h-80 animate-pulse bg-tint" />
          <div className="flex flex-col gap-10 px-16 pb-16 pt-12">
            <div className="h-55 w-55 animate-pulse rounded-3xl bg-tint" />
            <div className="h-18 w-2/3 animate-pulse rounded-2xl bg-tint" />
            <div className="h-13 w-full animate-pulse rounded-2xl bg-tint" />
            <div className="h-13 w-4/5 animate-pulse rounded-2xl bg-tint" />
            <div className="mt-8 h-32 w-full animate-pulse rounded-xl bg-tint" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** #chat content for the Discover page. */
export function DiscoverMain() {
  const c = useController()
  const bind = useAct()
  const entries = Array.isArray(c.discoverEntries) ? c.discoverEntries : []
  const loading = !c.discoverLoaded && c.discoverLoading
  const hasError = !loading && !!c.discoverError && entries.length === 0

  return (
    <div id="discover-page" className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1080px] px-20 py-20">
        <CategoryTabs />
        <Hero />
        <section aria-label="Communities" className="mt-20">
          <div className="flex items-baseline justify-between gap-10">
            <h2 className="text-xl font-bold text-text">Featured communities</h2>
            {c.discoverLoaded ? (
              <span className="text-md text-sub">
                {entries.length} public {entries.length === 1 ? 'community' : 'communities'}
              </span>
            ) : null}
          </div>
          {loading ? (
            <Skeleton />
          ) : hasError ? (
            <div
              role="alert"
              className="mt-12 flex flex-col items-center gap-8 rounded-4xl border border-border bg-surface px-20 py-24 text-center"
            >
              <Icon name="AlertCircle" size={28} />
              <h3 className="text-lg font-semibold text-text">Could not load Discover</h3>
              <p className="max-w-[380px] text-md text-sub">
                {c.discoverError || 'The public directory is unavailable right now.'}
              </p>
              <button
                type="button"
                {...bind('discover-refresh')}
                className="mt-4 rounded-xl bg-purple px-14 py-9 text-md font-medium text-white hover:bg-accent hover:text-bg"
              >
                Retry
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className="mt-12 flex flex-col items-center gap-8 rounded-4xl border border-border bg-surface px-20 py-24 text-center">
              <Icon name="Compass" size={28} />
              <h3 className="text-lg font-semibold text-text">No public communities yet</h3>
              <p className="max-w-[380px] text-md text-sub">
                Be the first to make your community public, or check back soon.
              </p>
              <button
                type="button"
                {...bind('discover-refresh')}
                className="mt-4 rounded-xl bg-purple px-14 py-9 text-md font-medium text-white hover:bg-accent hover:text-bg"
              >
                Refresh
              </button>
            </div>
          ) : (() => {
            const filtered = selectDiscoverEntries(entries, c.discoverCategory || 'home', c.discoverQuery || '')
            if (!filtered.length) {
              return (
                <div className="mt-12 flex flex-col items-center gap-8 rounded-4xl border border-border bg-surface px-20 py-24 text-center">
                  <Icon name="Search" size={28} />
                  <h3 className="text-lg font-semibold text-text">No communities match your search.</h3>
                  <p className="max-w-[380px] text-md text-sub">
                    Try a different category or clear your search and filters.
                  </p>
                  <button
                    type="button"
                    {...bind('discover-clear')}
                    className="mt-4 rounded-xl border border-border px-14 py-9 text-md font-medium text-sub hover:bg-field hover:text-text"
                  >
                    Clear filters
                  </button>
                </div>
              )
            }
            return (
              <div className="mt-12 grid grid-cols-1 compact:grid-cols-2 wide:grid-cols-3 gap-16">
                {filtered.map((entry) => (
                  <DiscoverCard key={entry.owner} entry={entry} />
                ))}
              </div>
            )
          })()}
        </section>
        <footer className="mt-20 border-t border-border pt-12 text-center text-sm text-sub">
          Public communities are hosted on Freecord over Freenet. Anyone can join; be kind and
          follow each community's rules.
        </footer>
      </div>
    </div>
  )
}
