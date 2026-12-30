import { useEffect, useRef, type ReactNode } from 'react'
import { IconButton } from '@freecord/ui/freecord/primitives'
import { DebugPanel } from '../dialogs/debug.tsx'
import type { FreecordController } from '../controller.ts'

function snapshotTime(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString()
}

export function DebugRegion({ controller }: { controller: FreecordController }): ReactNode {
  const info = controller.debugInfo()
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = panel.current
    if (!el) return
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true })
    return () => {
      if (el.contains(document.activeElement))
        document.querySelector<HTMLElement>('#top [data-act="debug-panel"]')?.focus()
    }
  }, [])
  const active = info.channels.find((channel) => channel.id === info.activeChannel)
  const where = info.community
    ? [info.community.name, controller.settings ? 'Settings' : active ? `#${active.name}` : ''].filter(Boolean).join(' · ')
    : controller.home
      ? 'Home'
      : controller.discover
        ? 'Discover'
        : controller.about
          ? 'About'
          : '' // controller.community is null on Home/Discover/About; header only needs route context then.
  const time = snapshotTime(info.capturedAt)
  return (
    <aside
      id="debug-drawer"
      ref={panel}
      tabIndex={-1}
      aria-label="Debug panel"
      className="absolute inset-y-0 right-0 z-panel flex w-[min(440px,100%)] flex-col border-l border-border bg-side shadow-panel"
    >
      <div className="flex flex-none items-start justify-between gap-10 border-b border-border px-14 py-10">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
            <h2 className="m-0 text-lg font-semibold leading-base text-text">Debug details</h2>
            {info.build ? (
              <span className="w-fit max-w-full rounded-full bg-field px-8 py-2 font-mono text-xs leading-base text-sub">
                {info.build}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-10 gap-y-2 text-sm leading-base">
            {where ? <span className="min-w-0 truncate font-medium text-body">{where}</span> : null}
            <span
              className="flex items-center gap-5 text-sub"
              title={info.community ? info.capturedAt || undefined : undefined}
            >
              <span
                aria-hidden="true"
                className={`h-6 w-6 flex-none rounded-full ${info.community ? 'bg-green' : 'bg-sub'}`}
              />
              {info.community ? 'Live snapshot' : 'No community loaded'}
              {info.community && time ? ` · ${time}` : ''}
            </span>
          </div>
        </div>
        <IconButton
          act="debug-panel"
          icon="X"
          label="Close debug panel"
          className="h-32 w-32 flex-none max-mobile:h-44 max-mobile:w-44"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-12 max-mobile:p-8">
        <DebugPanel info={info} embedded />
      </div>
    </aside>
  )
}
