import type { ReactNode } from 'react'
import { IconButton } from '@freecord/ui/freecord/primitives'
import { DebugPanel } from '../dialogs/debug.tsx'
import type { FreecordController } from '../controller.ts'

export function DebugRegion({ controller }: { controller: FreecordController }): ReactNode {
  const info = controller.debugInfo()
  return (
    <aside
      id="debug-drawer"
      aria-label="Debug panel"
      className="absolute inset-y-0 right-0 z-panel flex w-[min(440px,100%)] flex-col border-l border-border bg-side shadow-panel"
    >
      <div className="flex flex-none items-start justify-between gap-10 border-b border-border px-14 py-10">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
            <h2 className="m-0 text-lg font-semibold leading-base text-text">Debug details</h2>
            {info.build ? (
              <span className="w-fit max-w-full rounded-full bg-field px-8 py-2 font-mono text-xs leading-base text-sub">
                {info.build}
              </span>
            ) : null}
          </div>
          <p className="m-0 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm leading-base text-sub">
            <span className="flex items-center gap-5">
              <span aria-hidden="true" className="h-6 w-6 flex-none rounded-full bg-green" />
              Live snapshot
            </span>
            {info.capturedAt ? <span>· {info.capturedAt}</span> : null}
          </p>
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
