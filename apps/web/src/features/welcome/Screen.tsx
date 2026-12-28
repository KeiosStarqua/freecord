import type { ReactNode } from 'react'
import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'
import { useAct } from '@freecord/ui/freecord/primitives'

const DEFAULT_MESSAGE = 'Your communities on Freenet. Create your identity first, then join or start communities whenever you like.'

type ActionKind = 'primary' | 'row' | 'quiet'

const ACTION_CLASS: Record<ActionKind, string> = {
  primary:
    'flex w-full items-center justify-center gap-8 rounded-2xl bg-purple px-16 py-11 text-lg font-semibold text-white transition-colors hover:bg-accent hover:text-bg disabled:opacity-disabled',
  row: 'flex w-full items-center gap-10 rounded-2xl border border-border px-14 py-10 text-left text-md font-medium text-body transition-colors hover:bg-surface hover:text-text disabled:opacity-disabled',
  quiet:
    'flex w-full items-center gap-8 rounded-xl px-10 py-8 text-left text-md font-medium text-sub transition-colors hover:bg-field hover:text-text disabled:opacity-disabled',
}

function Action({
  op,
  label,
  icon,
  id = '',
  kind = 'row',
}: {
  op: string
  label: string
  icon: string
  id?: string
  kind?: ActionKind
}) {
  const bind = useAct()
  return (
    <button type="button" className={ACTION_CLASS[kind]} {...bind(op, id)}>
      <Icon name={icon} size={17} />
      <span className="flex-1">{label}</span>
      {kind === 'row' ? <Icon name="ChevronRight" size={15} /> : null}
    </button>
  )
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="w-[calc(100%-32px)] max-w-welcome overflow-hidden rounded-[18px] border border-border bg-side text-center">
      <div className="h-120 overflow-hidden border-b border-border">
        <img src="/field.svg" alt="" className="h-full w-full object-cover" />
      </div>
      {children}
    </div>
  )
}

function Heading() {
  return (
    <>
      <img src="/logo.svg" width={56} height={56} alt="" className="-mt-28 rounded-2xl border border-border bg-side p-8" />
      <h1 className="mt-10 text-3xl font-bold tracking-tight text-text">Freecord</h1>
    </>
  )
}

function Loading({ text }: { text: string }) {
  return (
    <Frame>
      <div className="flex flex-col items-center px-24 pb-24 pt-0">
        <Heading />
        <div
          className="mx-auto mt-18 h-26 w-26 animate-spin rounded-full border-2 border-border border-t-accent"
          aria-hidden="true"
        />
        <p className="mt-12 text-md text-body" role="status">
          {text}
        </p>
        <small className="mt-6 max-w-[340px]">A new peer may take a minute to open your identity or community.</small>
      </div>
    </Frame>
  )
}

function Welcome({ message }: { message: string }) {
  const c = useController()
  const native = c.native
  const hasVault = !!native?.vaultCtx
  const needsIdentity = !!native && !hasVault
  return (
    <Frame>
      <div className="flex flex-col items-center px-24 pb-24 pt-0">
        <Heading />
        <p className="mt-6 max-w-[380px] text-md leading-content text-sub">{message || DEFAULT_MESSAGE}</p>
        {message ? (
          <div
            role="alert"
            className="mt-14 flex w-full items-start gap-10 rounded-2xl border border-red bg-tint px-12 py-10 text-left text-md text-red"
          >
            <Icon name="AlertCircle" size={17} />
            <span className="min-w-0 flex-1 break-words">{message}</span>
          </div>
        ) : null}
        <div className="mt-18 flex w-full flex-col gap-8">
          {native && hasVault ? (
            <Action op="home" label="Open Home" icon="ArrowRight" kind="primary" />
          ) : needsIdentity ? (
            <Action op="identity" label="Create identity" icon="UserRound" kind="primary" />
          ) : (
            <Action op="new" label="Create community" icon="Plus" kind="primary" />
          )}
          <p className="text-sm text-sub">
            {needsIdentity ? 'No community needed. Add or join one later.' : 'Choose how to continue.'}
          </p>
          <div className="mt-4 flex flex-col gap-6">
            {native && hasVault ? <Action op="new" label="Create community" icon="Plus" /> : null}
            <Action op="join" label="Join with code" icon="UserPlus" />
            <Action op="directory" label="Find a community" icon="Compass" />
            <Action op="claim" label="Check application" icon="KeyRound" />
          </div>
          {needsIdentity ? (
            <div className="mt-14 flex w-full flex-col gap-2 text-left">
              <div className="px-10 text-xs font-bold uppercase tracking-caps text-sub">Already have an identity?</div>
              {native?.vaultToken ? (
                <Action op="unlock" label="Unlock identity" icon="KeyRound" kind="quiet" />
              ) : null}
              <Action op="recover" label="Use recovery phrase" icon="KeyRound" kind="quiet" />
              <Action op="restore" label="Open identity file" icon="KeyRound" kind="quiet" />
            </div>
          ) : null}
          {message ? <Action op="reload" label="Retry connection" icon="RefreshCw" kind="quiet" /> : null}
        </div>
      </div>
    </Frame>
  )
}

// Replaces the chat pane while no room is open (connecting, syncing, or empty/error welcome).
export function Screen() {
  const { screen } = useController()
  if (!screen) return null
  return screen.kind === 'loading' ? <Loading text={screen.text} /> : <Welcome message={screen.message} />
}
