import { useAct } from '@freecord/ui/freecord/primitives'
import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'

/** #side content for the About page. */
export function AboutSide() {
  const c = useController()
  const bind = useAct()
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="brandline">
        <b>About</b>
        <button type="button" className="ic" title="App preferences" aria-label="App preferences" {...bind('prefs')}>
          <Icon name="Settings" size={17} />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-12 overflow-y-auto px-12 py-12">
        <div
          aria-current="page"
          className="flex flex-col gap-8 rounded-3xl border border-border bg-surface px-12 py-12"
        >
          <img src="/logo.svg" alt="" width={40} height={40} className="rounded-xl" />
          <div>
            <strong className="block text-md font-semibold text-text">Freecord</strong>
            <small className="mt-2 block text-sm leading-content text-sub">Community chat on Freenet.</small>
          </div>
        </div>
        <button
          type="button"
          {...bind('about-back')}
          className="mt-auto flex w-full items-center gap-10 rounded-2xl border border-border px-12 py-9 text-left text-md font-medium text-sub transition-colors hover:bg-surface hover:text-text"
        >
          <Icon name="ArrowLeft" size={17} />
          {c.m ? 'Back to community' : 'Back to Home'}
        </button>
      </div>
    </div>
  )
}
