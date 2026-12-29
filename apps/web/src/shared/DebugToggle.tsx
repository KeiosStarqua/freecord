import type { ReactNode } from 'react'
import { IconButton } from '@freecord/ui/freecord/primitives'
import { useController } from './controller-context.tsx'

/** Top-bar Debug toggle; only shown while the Debug preference is on. */
export function DebugToggle({ className = '' }: { className?: string }): ReactNode {
  const c = useController()
  if (!c.pref.debug) return null
  return (
    <IconButton
      act="debug-panel"
      icon="Bug"
      label="Debug details"
      aria-pressed={c.debugOpen}
      className={`${c.debugOpen ? 'bg-tint text-highlight' : ''} ${className}`.trim()}
    />
  )
}
