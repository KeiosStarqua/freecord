import { IconButton } from '@freecord/ui/freecord/primitives'
import { Icon } from '../../shared/Icon.tsx'
import { DebugToggle } from '../../shared/DebugToggle.tsx'

/** #top content for the About page. */
export function AboutTop() {
  return (
    <>
      <IconButton act="mobile" icon="Menu" label="Navigation" className="mobile" />
      <IconButton act="about-back" icon="ArrowLeft" label="Back" />
      <div className="title">
        <Icon name="Info" size={23} />
        <h2>About Freecord</h2>
      </div>
      <div className="toolbar">
        <DebugToggle />
      </div>
    </>
  )
}
