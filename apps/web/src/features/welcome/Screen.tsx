import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'
import { useAct } from '@freecord/ui/freecord/primitives'

const DEFAULT_MESSAGE = 'Your communities on Freenet. Create a private space or join one with a Freecord invitation.'

function Loading({ text }: { text: string }) {
  return (
    <div className="welcome">
      <div className="hill" />
      <img width={56} src="/logo.svg" alt="" />
      <h1>Freecord</h1>
      <div
        className="mx-auto mt-14 h-26 w-26 animate-spin rounded-full border-2 border-border border-t-accent"
        aria-hidden="true"
      />
      <p role="status">{text}</p>
      <small>A new peer may take a minute to load a community.</small>
    </div>
  )
}

type ActionProps = { op: string; label: string; icon: string; id?: string; primary?: boolean }
function Action({ op, label, icon, id = '', primary = false }: ActionProps) {
  const bind = useAct()
  return (
    <button type="button" className={primary ? 'primary' : ''} {...bind(op, id)}>
      <Icon name={icon} size={17} />
      {label}
    </button>
  )
}

function Welcome({ message }: { message: string }) {
  const c = useController()
  const native = c.native
  return (
    <div className="welcome">
      <div className="hill" />
      <img src="/logo.svg" width={56} alt="" />
      <h1>Freecord</h1>
      <p>{message || DEFAULT_MESSAGE}</p>
      <div className="actions">
        <Action op="new" label="Create community" icon="Plus" primary />
        <Action op="join" label="Join with code" icon="UserPlus" />
        <Action op="directory" label="Find by key" icon="Compass" />
        <Action op="claim" label="Check application" icon="KeyRound" />
        {native && !native.vaultCtx && native.vaultToken ? <Action op="unlock" label="Unlock identity" icon="KeyRound" /> : null}
        {native ? (
          <>
            <Action op="recover" label="Use recovery phrase" icon="KeyRound" />
            <Action op="restore" label="Open identity file" icon="KeyRound" />
          </>
        ) : null}
        <Action op="reload" label="Retry" icon="RefreshCw" />
      </div>
      {c.rooms.map((r: any) => (
        <Action key={r.owner_key} op="room" label={r.name} icon="Orbit" id={r.owner_key} />
      ))}
    </div>
  )
}

// Replaces the chat pane while no room is open (connecting, syncing, or empty/error welcome).
export function Screen() {
  const { screen } = useController()
  if (!screen) return null
  return screen.kind === 'loading' ? <Loading text={screen.text} /> : <Welcome message={screen.message} />
}
