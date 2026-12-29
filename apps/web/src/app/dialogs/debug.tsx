import type { ReactNode } from 'react'
import type {
  DebugChannel,
  DebugContract,
  DebugInfo,
  DebugMessageGroup,
} from '../../debug.ts'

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

function ContractKey({ value }: { value: string }): ReactNode {
  return (
    <code className="block select-all break-all rounded-lg bg-rail px-8 py-6 font-mono text-xs leading-content text-body">
      {value}
    </code>
  )
}

function ContractRow({ contract }: { contract: DebugContract }): ReactNode {
  return (
    <div className="flex flex-col gap-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-2">
        <span className="text-md font-medium text-text">{contract.role}</span>
        <span className="shrink-0 font-mono text-xs text-sub tabular-nums">
          policy v{contract.version} · {contract.rows} rows
        </span>
      </div>
      <span className="font-mono text-xs text-sub">
        {contract.kind} / {contract.slot}
      </span>
      <ContractKey value={contract.key} />
    </div>
  )
}

function ContractList({ contracts }: { contracts: DebugContract[] }): ReactNode {
  if (!contracts.length) return <p className="text-sm leading-content text-sub">No loaded contracts.</p>
  return (
    <div className="flex flex-col divide-y divide-border">
      {contracts.map((contract) => (
        <ContractRow key={contract.kind + contract.slot + contract.key} contract={contract} />
      ))}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: ReactNode }): ReactNode {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-xs text-sub">{label}</dt>
      <dd className="text-md font-medium text-text tabular-nums">{value}</dd>
    </div>
  )
}

function ChannelBlock({ channel }: { channel: DebugChannel }): ReactNode {
  const journal =
    channel.journalSegments.length > 0
      ? `${channel.journalSegments.length} segment${channel.journalSegments.length === 1 ? '' : 's'}`
      : 'none loaded'
  return (
    <div className="flex flex-col gap-4 border-t border-border pt-12">
      <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
        <div className="flex min-w-0 flex-col gap-2">
          <span className="truncate text-md font-semibold text-text">{channel.name}</span>
          <span className="font-mono text-xs text-sub">
            #{channel.id} · {channel.type} · {channel.loadedRecords} loaded records
          </span>
        </div>
        <span className="shrink-0 rounded-full bg-field px-8 py-2 text-xs font-medium text-body">
          {channel.mode}
        </span>
      </div>
      <span className="text-xs text-sub tabular-nums">
        paged flag {channel.paged ? 'on' : 'off'} · legacy pages {channel.legacyPages} · journal {journal}
      </span>
      <ContractList contracts={channel.contracts} />
    </div>
  )
}

function MessageGroupRow({ group }: { group: DebugMessageGroup }): ReactNode {
  return (
    <div className="flex flex-col gap-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-2">
        <span className="text-md font-medium text-text">
          {sourceLabel(group)}
          <span className="ml-6 font-mono text-xs font-normal text-sub">{group.slot}</span>
        </span>
        <span className="shrink-0 font-mono text-xs text-sub tabular-nums">
          {group.messages} record{group.messages === 1 ? '' : 's'}
        </span>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-2 font-mono text-xs text-sub tabular-nums">
        <span>
          policy {group.version == null ? 'unknown' : 'v' + group.version} ·{' '}
          {group.rows == null ? 'unknown' : group.rows + ' rows'}
        </span>
        {group.first ? <span>{timeRange(group)}</span> : null}
      </div>
      <ContractKey value={group.contract} />
    </div>
  )
}

export function DebugPanel({ info }: { info: DebugInfo }): ReactNode {
  const community = info.community
  if (!community) {
    return (
      <section aria-label="Debug details" className="flex flex-col gap-8 border-t border-border pt-14">
        <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-4">
          <h3 className="text-md font-semibold text-text">Debug details</h3>
          {info.build ? <span className="font-mono text-xs text-sub">{info.build}</span> : null}
        </div>
        <p className="text-md leading-content text-sub">
          Open a community to inspect its contract IDs, policy versions, and loaded message storage.
        </p>
      </section>
    )
  }
  return (
    <section aria-label="Debug details" className="flex flex-col gap-14 border-t border-border pt-14">
      <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-4">
        <div className="flex flex-col gap-2">
          <h3 className="text-md font-semibold text-text">Debug details</h3>
          <p className="text-sm leading-content text-sub">
            {info.capturedAt ? `Loaded snapshot · ${info.capturedAt}` : 'Loaded snapshot'}
          </p>
        </div>
        {info.build ? <span className="font-mono text-xs text-sub">{info.build}</span> : null}
      </div>

      <div className="flex flex-col gap-8">
        <h4 className="text-sm font-semibold text-text">Community</h4>
        <dl className="grid grid-cols-2 gap-x-16 gap-y-8 max-mobile:grid-cols-1">
          <Metric label="Name" value={community.name || '—'} />
          <Metric label="Layout version" value={`v${community.layoutVersion}`} />
          <Metric label="Key epoch" value={community.epoch} />
          <Metric label="Privacy" value={community.privacy || '—'} />
          <Metric
            label="History window"
            value={`${community.historyBudget} records per channel`}
          />
          <Metric
            label="Message limit"
            value={`${community.maxMessageSize} bytes`}
          />
          <Metric label="Open join" value={community.openJoin ? 'On' : 'Off'} />
          <Metric label="Loaded records" value={community.loadedRecords} />
        </dl>
        <div className="flex flex-col gap-2">
          <span className="text-xs text-sub">Community owner key</span>
          <ContractKey value={community.ownerKey} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-xs text-sub">My verifying key</span>
          <ContractKey value={community.selfKey || '—'} />
        </div>
      </div>

      <div className="flex flex-col gap-8">
        <div className="flex items-baseline justify-between gap-12">
          <h4 className="text-sm font-semibold text-text">Community contracts</h4>
          <span className="font-mono text-xs text-sub tabular-nums">
            {info.communityContracts.length} loaded
          </span>
        </div>
        <ContractList contracts={info.communityContracts} />
      </div>

      <div className="flex flex-col gap-8">
        <div className="flex items-baseline justify-between gap-12">
          <h4 className="text-sm font-semibold text-text">Channels</h4>
          <span className="font-mono text-xs text-sub tabular-nums">
            {info.channels.length} channel{info.channels.length === 1 ? '' : 's'}
          </span>
        </div>
        {info.channels.length ? (
          <div className="flex flex-col gap-12">
            {info.channels.map((channel) => (
              <ChannelBlock key={channel.id} channel={channel} />
            ))}
          </div>
        ) : (
          <p className="text-sm leading-content text-sub">This community has no loaded channels.</p>
        )}
      </div>

      <div className="flex flex-col gap-8">
        <div className="flex items-baseline justify-between gap-12">
          <h4 className="text-sm font-semibold text-text">Message storage</h4>
          <span className="font-mono text-xs text-sub tabular-nums">
            {info.messageGroups.length} contract{info.messageGroups.length === 1 ? '' : 's'} ·{' '}
            {community.loadedRecords} loaded records
          </span>
        </div>
        {info.messageGroups.length ? (
          <div className="flex flex-col divide-y divide-border">
            {info.messageGroups.map((group) => (
              <MessageGroupRow
                key={group.source + group.slot + group.contract + group.channel}
                group={group}
              />
            ))}
          </div>
        ) : (
          <p className="text-sm leading-content text-sub">
            No records are loaded in this snapshot yet.
          </p>
        )}
      </div>
    </section>
  )
}
