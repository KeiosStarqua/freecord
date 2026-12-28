import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'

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
      <small>A new peer may take a minute to load a room.</small>
    </div>
  )
}

type ActionProps = { op: string; label: string; icon: string; id?: string; primary?: boolean; run: (op: string, id?: string) => void }
function Action({ op, label, icon, id = '', primary = false, run }: ActionProps) {
  return (
    <button type="button" className={primary ? 'primary' : ''} data-act={op} data-id={id} data-react onClick={() => run(op, id)}>
      <Icon name={icon} size={17} />
      {label}
    </button>
  )
}

function Welcome({ message }: { message: string }) {
  const c = useController()
  const run = (op: string, id = '') => c.handle(op, id).catch((e: unknown) => c.error(e))
  const native = c.native
  return (
    <div className="welcome">
      <div className="hill" />
      <img src="/logo.svg" width={56} alt="" />
      <h1>Freecord</h1>
      <p>{message || DEFAULT_MESSAGE}</p>
      <div className="actions">
        <Action run={run} op="new" label="Create community" icon="Plus" primary />
        <Action run={run} op="join" label="Join with code" icon="UserPlus" />
        <Action run={run} op="directory" label="Find by key" icon="Compass" />
        <Action run={run} op="claim" label="Check application" icon="KeyRound" />
        {native && !native.vaultCtx && native.vaultToken ? <Action run={run} op="unlock" label="Unlock identity" icon="KeyRound" /> : null}
        {native ? (
          <>
            <Action run={run} op="recover" label="Use recovery phrase" icon="KeyRound" />
            <Action run={run} op="restore" label="Open identity file" icon="KeyRound" />
          </>
        ) : null}
        <Action run={run} op="reload" label="Retry" icon="RefreshCw" />
      </div>
      {c.rooms.map((r: any) => (
        <Action run={run} key={r.owner_key} op="room" label={r.name} icon="Orbit" id={r.owner_key} />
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
