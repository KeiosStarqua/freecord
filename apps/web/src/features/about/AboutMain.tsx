import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ActionButton } from '@freecord/ui/freecord/primitives'
import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'
import { time } from '../../view.ts'

declare const __FREECORD_VERSION__: string

const BUILD = typeof __FREECORD_VERSION__ === 'string' ? __FREECORD_VERSION__ : ''

function CopyBuildButton({ value }: { value: string }): ReactNode {
  const c = useController()
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  const copy = async () => {
    if (!(await c.copy(value))) return
    setCopied(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 1500)
  }
  return (
    <button
      type="button"
      id="about-copy-build"
      onClick={copy}
      aria-label={copied ? 'Build number copied' : 'Copy build number'}
      className={`inline-flex flex-none items-center justify-center gap-8 rounded-xl border px-14 py-10 text-md font-medium transition-colors ${
        copied ? 'border-purple bg-tint text-text' : 'border-border text-body hover:border-purple hover:text-text'
      }`}
    >
      <Icon name={copied ? 'Check' : 'Copy'} size={16} />
      {copied ? 'Copied' : 'Copy build'}
    </button>
  )
}

function Row({
  label,
  value,
  mono = false,
}: {
  label: string
  value: string
  mono?: boolean
}): ReactNode {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <dt className="text-sm text-sub">{label}</dt>
      <dd
        className={`m-0 min-w-0 select-all break-all text-md leading-content text-body ${
          mono ? 'font-mono text-sm' : ''
        }`}
      >
        {value}
      </dd>
    </div>
  )
}

/** #chat content for the About page. */
export function AboutMain() {
  const c = useController()
  const m = c.m
  return (
    <div id="about-page" className="h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-[760px] flex-col gap-28 px-20 py-24 max-mobile:px-12 max-mobile:py-14">
        <header className="flex items-center gap-16">
          <img src="/logo.svg" alt="" width={56} height={56} className="flex-none rounded-3xl" />
          <div className="min-w-0">
            <h1 className="text-3xl font-bold tracking-tight text-text">Freecord</h1>
            <p className="mt-4 max-w-[560px] text-md leading-content text-sub">
              Community chat and direct messages on Freenet.
            </p>
          </div>
        </header>

        <section aria-labelledby="about-build-title" className="border-b border-border pb-28 last:border-b-0 last:pb-0">
          <h2 id="about-build-title" className="text-xl font-semibold tracking-tight text-text">
            Build
          </h2>
          <p className="mt-6 max-w-[620px] text-md leading-content text-sub">
            The version running on this device. Copy it when reporting a problem or checking whether an update has
            deployed.
          </p>
          <div className="mt-16 flex flex-col gap-12 rounded-3xl border border-border bg-surface px-16 py-14 compact:flex-row compact:items-center compact:justify-between">
            <div className="min-w-0">
              <p className="text-sm text-sub">Build number</p>
              <code
                id="about-build"
                className="mt-4 block select-all break-all font-mono text-lg leading-code text-text"
              >
                {BUILD || 'Unknown'}
              </code>
            </div>
            {BUILD ? <CopyBuildButton value={BUILD} /> : null}
          </div>
        </section>

        {m ? (
          <section aria-labelledby="about-connection-title">
            <h2 id="about-connection-title" className="text-xl font-semibold tracking-tight text-text">
              Connection
            </h2>
            <p className="mt-6 max-w-[620px] text-md leading-content text-sub">
              Peer and community details for the community currently loaded.
            </p>
            <dl className="mt-16 flex flex-col gap-12 rounded-3xl border border-border bg-surface px-16 py-14">
              <Row
                label="Mode"
                value={`${c.session?.mode || 'Client'} · ${m.config.privacy_mode} community`}
              />
              <Row label="Community owner key" value={c.room} mono />
              <Row label="My verifying key" value={m.self} mono />
              <Row
                label="Storage"
                value={`${m.messages.length} visible records · ${m.config.max_message_size} bytes each`}
              />
              <Row label="Last sync" value={time(c.lastSnapshot)} />
            </dl>
            <p className="mt-10 text-sm leading-content text-sub">
              {m.warning ? `${m.warning} ` : ''}Restricted channels have separate keys.
            </p>
            <div className="mt-14">
              <ActionButton act="reload" label="Refresh peer" icon="RefreshCw" />
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}
