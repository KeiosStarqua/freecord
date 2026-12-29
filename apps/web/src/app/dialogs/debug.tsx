import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon, useActionDispatch } from '@freecord/ui/freecord/primitives'
import type { DebugChannel, DebugContract, DebugInfo, DebugMessageGroup } from '../../debug.ts'

const SOURCE_LABELS: Record<string, string> = {
  chat: 'Chat',
  events: 'Events & polls',
  files: 'Files',
  votes: 'Poll votes',
  calls: 'Call presence',
}

function when(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function timeRange(group: DebugMessageGroup): string {
  if (!group.first) return ''
  const first = when(group.first)
  if (group.first === group.last) return first
  return `${first} → ${when(group.last)}`
}

function sourceLabel(group: DebugMessageGroup): string {
  if (group.source === 'chat' && group.slot.startsWith('v3j-'))
    return 'Journal fallback · newest loaded segment'
  if (group.source === 'chat' && group.slot === 'journal') return 'Journal fallback'
  return SOURCE_LABELS[group.source] || group.source
}

function plural(count: number, one: string, many = one + 's'): string {
  return `${count} ${count === 1 ? one : many}`
}

function modeStyle(mode: string): string {
  if (mode.includes('pending')) return 'bg-field text-red'
  if (mode.includes('v3')) return 'bg-tint text-highlight'
  return 'bg-field text-sub'
}

function CopyButton({ value, label }: { value: string; label: string }): ReactNode {
  const dispatch = useActionDispatch()
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  const copy = () => {
    const result = dispatch('copy', value, null)
    if (!result || typeof (result as PromiseLike<unknown>).then !== 'function') return
    Promise.resolve(result).then(
      () => {
        setCopied(true)
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => setCopied(false), 1500)
      },
      () => {},
    )
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      title={copied ? 'Copied' : 'Copy'}
      className={`ic inline-flex h-28 w-28 flex-none items-center justify-center rounded-lg p-0 transition-colors ${
        copied ? 'bg-tint text-highlight' : 'text-sub hover:bg-field hover:text-text'
      }`}
    >
      <Icon name={copied ? 'Check' : 'Copy'} size={14} />
    </button>
  )
}

function KeyField({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <div className="flex flex-col gap-4">
      <span className="text-sm text-sub">{label}</span>
      <div className="flex items-start gap-8 rounded-xl bg-field/40 px-10 py-6">
        <code className="min-w-0 flex-1 select-all break-all text-balance rounded-none bg-transparent px-0 pt-4 pb-0 font-mono text-xs leading-code text-body">
          {value || '—'}
        </code>
        {value ? <CopyButton value={value} label={label} /> : null}
      </div>
    </div>
  )
}

function Metric({ label, value }: { label: string; value: ReactNode }): ReactNode {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <dt className="text-sm leading-base text-sub">{label}</dt>
      <dd className="m-0 break-words text-md font-medium leading-base text-text tabular-nums">{value}</dd>
    </div>
  )
}

function Section({
  title,
  meta,
  heading = 'h4',
  children,
}: {
  title: string
  meta?: ReactNode
  heading?: 'h3' | 'h4'
  children: ReactNode
}): ReactNode {
  const Heading = heading
  return (
    <section aria-label={title} className="flex flex-col gap-8">
      <div className="flex items-baseline justify-between gap-12 border-b border-border pb-6">
        <Heading className="m-0 text-md font-semibold leading-base text-text">{title}</Heading>
        {meta ? (
          <span className="shrink-0 font-mono text-xs leading-base text-sub tabular-nums">{meta}</span>
        ) : null}
      </div>
      {children}
    </section>
  )
}

function ContractList({ contracts }: { contracts: DebugContract[] }): ReactNode {
  if (!contracts.length) return <p className="m-0 text-sm leading-content text-sub">No loaded contracts.</p>
  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
      {contracts.map((contract) => (
        <ContractRow key={contract.kind + contract.slot + contract.key} contract={contract} />
      ))}
    </ul>
  )
}

function ContractRow({ contract }: { contract: DebugContract }): ReactNode {
  return (
    <li className="flex flex-col gap-3 py-7 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-2">
        <span className="min-w-0 break-words text-md font-medium leading-base text-text">
          {contract.role}
        </span>
        <span className="shrink-0 font-mono text-xs leading-base text-sub tabular-nums">
          policy v{contract.version} · {plural(contract.rows, 'row')}
        </span>
      </div>
      <div className="flex items-center gap-8">
        <div className="flex min-w-0 flex-1 flex-col gap-2 font-mono text-xs leading-code">
          <span className="text-sub">
            {contract.kind} / {contract.slot}
          </span>
          <code className="min-w-0 select-all break-all text-balance rounded-none bg-transparent p-0 font-mono text-xs leading-code text-body">
            {contract.key}
          </code>
        </div>
        <CopyButton value={contract.key} label={`${contract.role} contract ID`} />
      </div>
    </li>
  )
}

function ChannelRow({
  channel,
  defaultOpen,
  embedded,
}: {
  channel: DebugChannel
  defaultOpen: boolean
  embedded: boolean
}): ReactNode {
  const [open, setOpen] = useState(defaultOpen)
  useEffect(() => {
    if (defaultOpen) setOpen(true)
  }, [defaultOpen])
  const journal = channel.journalSegments.length
    ? `${channel.journalSegments.length} (${channel.journalSegments.join(', ')})`
    : 'none loaded'
  return (
    <details
      className="group border-t border-border first:border-t-0"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center gap-10 rounded-xl py-9 pr-4 hover:bg-field/40 max-mobile:px-2 [&::-webkit-details-marker]:hidden">
        <span className="flex h-24 w-24 flex-none items-center justify-center rounded-lg bg-field text-sub transition-transform group-open:rotate-90">
          <Icon name="ChevronRight" size={14} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-3">
          <span className="flex flex-wrap items-center gap-x-8 gap-y-3">
            <span className="truncate text-md font-semibold leading-base text-text">
              {channel.name}
            </span>
            <span
              className={`whitespace-nowrap rounded-full px-8 py-2 text-xs font-medium leading-base ${modeStyle(channel.mode)}`}
            >
              {channel.mode}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-x-8 gap-y-2 font-mono text-xs leading-base text-sub tabular-nums">
            <span>
              #{channel.id} · {channel.type}
            </span>
            <span>{plural(channel.loadedRecords, 'record')} loaded</span>
            <span>{plural(channel.contracts.length, 'contract')}</span>
          </span>
        </span>
      </summary>
      <div
        className={`flex flex-col gap-8 pb-12 pr-2 ${embedded ? 'pl-0' : 'pl-34 max-mobile:pl-0'}`}
      >
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2 font-mono text-xs leading-base text-sub tabular-nums">
          <span>paged flag {channel.paged ? 'on' : 'off'}</span>
          <span aria-hidden="true">·</span>
          <span>legacy pages {channel.legacyPages}</span>
          <span aria-hidden="true">·</span>
          <span>journal {journal}</span>
        </div>
        <ContractList contracts={channel.contracts} />
      </div>
    </details>
  )
}

function MessageGroupRow({ group }: { group: DebugMessageGroup }): ReactNode {
  return (
    <li className="flex flex-col gap-3 py-7 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-2">
        <span className="min-w-0 break-words text-md font-medium leading-base text-text">
          {sourceLabel(group)}
          <span className="ml-6 font-mono text-xs font-normal text-sub">{group.slot}</span>
        </span>
        <span className="shrink-0 font-mono text-xs leading-base text-sub tabular-nums">
          {plural(group.messages, 'record')}
        </span>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-2 font-mono text-xs leading-base text-sub tabular-nums">
        <span>
          policy {group.version == null ? 'unknown' : 'v' + group.version} ·{' '}
          {group.rows == null ? 'unknown rows' : plural(group.rows, 'row')}
        </span>
        {group.first ? <span>{timeRange(group)}</span> : null}
      </div>
      <div className="flex items-center gap-8">
        <code className="min-w-0 flex-1 select-all break-all text-balance rounded-none bg-transparent p-0 font-mono text-xs leading-code text-body">
          {group.contract}
        </code>
        <CopyButton value={group.contract} label="Message storage contract ID" />
      </div>
    </li>
  )
}

export function DebugPanel({
  info,
  embedded = false,
}: {
  info: DebugInfo
  embedded?: boolean
}): ReactNode {
  const community = info.community
  const heading = embedded ? 'h3' : 'h4'
  const shell = embedded
    ? 'flex flex-col gap-14'
    : 'flex flex-col gap-14 rounded-2xl border border-border bg-rail/40 p-14 max-mobile:p-10'
  const metrics = embedded ? 'grid-cols-2' : 'grid-cols-3 max-mobile:grid-cols-2'
  if (!community) {
    return (
      <section aria-label="Debug details" className={shell}>
        {embedded ? null : (
          <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-4">
            <h3 className="m-0 text-lg font-semibold leading-base text-text">Debug details</h3>
            {info.build ? (
              <span className="font-mono text-xs leading-base text-sub">{info.build}</span>
            ) : null}
          </div>
        )}
        <p className="m-0 text-md leading-content text-sub">
          Open a community to inspect its contract IDs, policy versions, and loaded message storage.
        </p>
      </section>
    )
  }
  return (
    <section aria-label="Debug details" className={shell}>
      {embedded ? null : (
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
          <div className="flex min-w-0 flex-col gap-2">
            <h3 className="m-0 text-lg font-semibold leading-base text-text">Debug details</h3>
            <p className="m-0 text-sm leading-base text-sub">
              {info.capturedAt ? `Loaded snapshot · ${info.capturedAt}` : 'Loaded snapshot'}
            </p>
          </div>
          {info.build ? (
            <span className="max-w-full rounded-full bg-field px-10 py-3 font-mono text-xs leading-base text-sub">
              {info.build}
            </span>
          ) : null}
        </div>
      )}

      <Section title="Community" heading={heading}>
        <dl className={`m-0 grid gap-x-16 gap-y-10 ${metrics}`}>
          <Metric label="Name" value={community.name || '—'} />
          <Metric label="Layout version" value={`v${community.layoutVersion}`} />
          <Metric label="Key epoch" value={community.epoch} />
          <Metric label="Privacy" value={community.privacy || '—'} />
          <Metric label="Open join" value={community.openJoin ? 'On' : 'Off'} />
          <Metric label="Loaded records" value={community.loadedRecords} />
          <Metric label="History window" value={`${community.historyBudget} records per channel`} />
          <Metric label="Message limit" value={`${community.maxMessageSize} bytes`} />
        </dl>
        <div className="flex flex-col gap-10">
          <KeyField label="Community owner key" value={community.ownerKey} />
          <KeyField label="My verifying key" value={community.selfKey} />
        </div>
      </Section>

      <Section
        title="Community contracts"
        heading={heading}
        meta={`${plural(info.communityContracts.length, 'contract')} loaded`}
      >
        <ContractList contracts={info.communityContracts} />
      </Section>

      <Section title="Channels" heading={heading} meta={plural(info.channels.length, 'channel')}>
        {info.channels.length ? (
          <div className="flex flex-col">
            {info.channels.map((channel) => (
              <ChannelRow
                key={channel.id}
                channel={channel}
                defaultOpen={channel.id === info.activeChannel}
                embedded={embedded}
              />
            ))}
          </div>
        ) : (
          <p className="m-0 text-sm leading-content text-sub">
            This community has no loaded channels.
          </p>
        )}
      </Section>

      <Section
        title="Message storage"
        heading={heading}
        meta={`${plural(info.messageGroups.length, 'contract')} · ${plural(community.loadedRecords, 'record')}`}
      >
        {info.messageGroups.length ? (
          <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
            {info.messageGroups.map((group) => (
              <MessageGroupRow
                key={group.source + group.slot + group.contract + group.channel}
                group={group}
              />
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm leading-content text-sub">
            No records are loaded in this snapshot yet.
          </p>
        )}
      </Section>
    </section>
  )
}
