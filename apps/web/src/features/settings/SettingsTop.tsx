import { IconButton } from '@freecord/ui/freecord/primitives'
import { Icon } from '../../shared/Icon.tsx'
import { DebugToggle } from '../../shared/DebugToggle.tsx'

/** #top content for the Community settings page. */
export function SettingsTop() {
  return (
    <>
      <IconButton act="mobile" icon="Menu" label="Navigation" className="mobile" />
      <IconButton act="settings-back" icon="ArrowLeft" label="Back to community" />
      <div className="title">
        <Icon name="SlidersHorizontal" size={23} />
        <h2>Community settings</h2>
      </div>
      <div className="toolbar">
        <DebugToggle />
      </div>
    </>
  )
}
