import { Fragment } from 'react'
import type { ReactNode } from 'react'
import {
  ActionButton,
  AreaField,
  CheckField,
  IconList,
  SelectField,
  TextField,
} from '@freecord/ui/freecord/primitives'

export const reportForm = (): ReactNode => (
  <AreaField label="Reason · encrypted for the owner" name="note" max={800} />
)

export const memberReportsForm = (
  reports: { who: string; note: string; message: string }[],
): ReactNode =>
  reports.length ? (
    reports.map((r, i) => (
      <Fragment key={i}>
        <p>
          <b>{r.who}</b> · {r.note}
        </p>
        <ActionButton act="jump" label="View reported message" icon="MessageCircle" id={r.message} />
      </Fragment>
    ))
  ) : (
    <p>No reports.</p>
  )

export const deputyActionsForm = (
  entries: { who: string; at: string; message: string; mine: boolean }[],
): ReactNode =>
  entries.length ? (
    entries.map((r, i) => (
      <Fragment key={i}>
        <p>
          {r.who} · {r.at}
        </p>
        <code>{r.message}</code>
        {r.mine ? <ActionButton act="mod-show" label="Undo hiding" icon="Eye" id={r.message} /> : null}
      </Fragment>
    ))
  ) : (
    <p>No hidden posts.</p>
  )

export const applicationsForm = (
  entries: { name: string; note: string; who: string; decision: string }[],
): ReactNode =>
  entries.length ? (
    entries.map((v, i) => (
      <div key={i}>
        <b>{v.name}</b>
        <p>{v.note}</p>
        {v.decision === 'pending' ? (
          <>
            <ActionButton act="approve" label="Approve" icon="UserPlus" id={v.who} />
            <ActionButton act="decline" label="Decline" icon="UserMinus" id={v.who} />
          </>
        ) : (
          v.decision
        )}
      </div>
    ))
  ) : (
    <p>No applications yet. Enable applications in community settings.</p>
  )

export const communityAccessForm = (room: string): ReactNode => (
  <>
    <p>Ask the owner to generate a signed invitation.</p>
    <ActionButton act="copy-key" label="Copy community key" icon="Copy" id={room} />
  </>
)

export const invitePeopleForm = ({
  code,
  links,
}: {
  code: string
  links: { id: string; label: string; hint: string; url: string }[]
}): ReactNode => (
  <>
    <AreaField label="Invite code · reusable until revoked" name="code" value={code} max={20000} />
    {links.length ? (
      <div className="flex flex-col gap-12">
        <span className="text-sm font-semibold text-sub">Invite links</span>
        {links.map((l) => (
          <div key={l.id} className="flex flex-col gap-6">
            <label htmlFor={'invite-link-' + l.id} className="flex-row items-baseline justify-between gap-8">
              <span>{l.label}</span>
              <small className="font-normal">{l.hint}</small>
            </label>
            <div className="flex items-center gap-6">
              <input
                id={'invite-link-' + l.id}
                name={'link-' + l.id}
                type="text"
                defaultValue={l.url}
                readOnly
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 text-sm"
              />
              <ActionButton
                act="copy-invite-link"
                label="Copy"
                icon="Copy"
                id={l.url}
                className="shrink-0"
                aria-label={'Copy ' + l.label}
              />
            </div>
          </div>
        ))}
      </div>
    ) : null}
    <small>
      Share privately. Each link opens Freecord with this invitation prefilled. Every recipient who joins creates their
      own member identity.
    </small>
    <ActionButton act="copy-invite" label="Copy code" icon="Copy" id={code} />
  </>
)

export const leaveCommunityForm = (): ReactNode => (
  <p>This removes the local membership. Back up your identity first.</p>
)

export const communityRulesForm = (rules: string): ReactNode => (
  <p className="content">{rules || 'No rules set.'}</p>
)

export interface PreserveStatus {
  room?: string
  enabled: boolean
  channels?: string[] | null
  updated_at?: number | null
  delegate: boolean
  delegate_scopes?: string[]
  last_check: {
    at: number
    available: number
    missing: number
    corrupt: number
    changed: number
    repaired: string[]
    skipped_changed: string[]
    failed: { logical_id: string; error: string }[]
  } | null
}

export const communitySettingsForm = ({
  name,
  rules,
  listed,
  openRequests,
  description,
  size,
  openJoin,
  category,
  tags,
  language,
  preserve,
  preserveStatus,
}: {
  name: string
  rules: string
  listed: boolean
  openRequests: boolean
  description: string
  size: number
  openJoin: boolean
  category: string
  tags: string
  language: string
  preserve: boolean
  preserveStatus: PreserveStatus
}): ReactNode => (
  <>
    <TextField label="Name" name="name" value={name} />
    <AreaField label="Rules" name="rules" value={rules} max={1500} required={false} />
    <TextField label="Public description" name="description" value={description} max={280} type="text" required={false} />
    <CheckField label="Public community · listed on Discover, anyone can join" name="openJoin" checked={openJoin} />
    <small>
      Turning this off hides the community from Discover and rotates access so old join links stop working.
    </small>
    <SelectField
      label="Discover category"
      name="category"
      value={category}
      options={[
        ['gaming', 'Gaming'],
        ['music', 'Music'],
        ['entertainment', 'Entertainment'],
        ['tech', 'Science & Tech'],
        ['education', 'Education'],
        ['student', 'Student Hubs'],
        ['art', 'Art'],
        ['social', 'Social'],
        ['sports', 'Sports'],
        ['other', 'Other'],
      ]}
    />
    <TextField label="Discover tags · comma separated" name="tags" value={tags} max={240} required={false} />
    <TextField label="Language code · e.g. en, vi" name="language" value={language} max={8} required={false} />
    <CheckField label="Private listing · allow key lookup" name="listed" checked={listed} />
    <CheckField label="Private listing · accept applications" name="requests" checked={openRequests} />
    <TextField label="Message bytes · 1000–64000" name="size" value={size} max={5} type="number" />
    <small>
      Listings are public. Applications are encrypted for the owner. The message size setting applies to this client.
    </small>
    <CheckField label="Preserve channel history on this node (opt-in)" name="preserve" checked={preserve} />
    <small>
      Periodically checks and keeps local copies of this community's history while this node is running. Requires
      Background permission from the node. Does not guarantee data stays on the network forever.
    </small>
    {preserve ? (
      <small>
        {preserveStatus.last_check
          ? `Last check ${new Date(preserveStatus.last_check.at).toLocaleString()}: ${preserveStatus.last_check.available} available, ${preserveStatus.last_check.missing} missing, ${preserveStatus.last_check.corrupt} corrupt, ${preserveStatus.last_check.changed} changed, ${preserveStatus.last_check.repaired.length} repaired, ${preserveStatus.last_check.failed.length} failed.`
          : 'Not checked yet.'}
      </small>
    ) : null}
    {!preserveStatus.delegate ? (
      <small>Background preservation is unavailable on this node; local backup and manual refresh still work.</small>
    ) : null}
  </>
)

export const rolesModerationForm = (roles: { id: string; name: string }[]): ReactNode => {
  const items: [string, string, string?, string?, string?][] = [
    ['role', 'New role', 'Plus'],
    ...roles.map((r): [string, string, string, string] => ['role', r.name, 'Shield', r.id]),
    ['filter', 'Word filter', 'ShieldAlert'],
    ['bans', 'Freecord bans', 'Ban'],
  ]
  return (
    <>
      <small>
        Contracts enforce signed membership, bans and channel posting access. Slow mode, filters and timeouts are
        client rules.
      </small>
      <IconList items={items} />
      <small>Deputies can hide posts and publish announcements. Only the owner can ban members.</small>
    </>
  )
}

export const filteredWordsForm = (words: string[]): ReactNode => (
  <AreaField label="One phrase per line" name="words" value={words.join('\n')} max={512} required={false} />
)

export const roleForm = ({
  id,
  role,
}: {
  id: string
  role: { name?: string; color?: string; announce?: boolean; speak?: boolean } | null
}): ReactNode => (
  <>
    <TextField label="Name" name="name" value={role?.name} max={25} />
    <TextField label="Display color" name="color" value={role?.color || '#ab91ff'} max={8} type="color" />
    <CheckField label="Publish announcements" name="announce" checked={!!role?.announce} />
    <CheckField label="Speak on stage after joining" name="speak" checked={!!role?.speak} />
    {role ? <ActionButton act="drop-role" label="Delete role" icon="Trash2" id={id} className="danger" /> : null}
  </>
)

export const assignRoleForm = ({
  roles,
  value,
}: {
  roles: { id: string; name: string }[]
  value?: string
}): ReactNode => (
  <SelectField
    label="Role"
    name="role"
    options={[['', 'Member'], ...roles.map((r): [string, string] => [r.id, r.name])]}
    value={value}
  />
)

export const historyPageForm = (): ReactNode => (
  <p>
    Create four new contracts for future posts, polls, votes and attachments. The current history stays visible.
  </p>
)

export const timeoutForm = (): ReactNode => (
  <>
    <SelectField
      label="Duration"
      name="mins"
      options={[
        ['0', 'Clear'],
        ['5', '5 minutes'],
        ['60', 'One hour'],
        ['1440', 'One day'],
      ]}
    />
    <small>Applies in this client. It cannot block a custom client.</small>
  </>
)

export const memberActionForm = (id: string): ReactNode => (
  <p>
    Freecord will apply this moderation action to the full key {id}. Banning also revokes the shared invitation
    credential.
  </p>
)

export const restoreMemberForm = (): ReactNode => (
  <p>
    Restore this signer and their invitation credential. Anyone who kept the same invitation can use its membership
    rights again.
  </p>
)

export const bansForm = (bans: { time: string; key: string }[]): ReactNode =>
  bans.length ? (
    bans.map((b, i) => (
      <Fragment key={i}>
        <p>{b.time}</p>
        <code>{b.key}</code>
        <ActionButton act="unban" label="Restore access" icon="UserPlus" id={b.key} />
      </Fragment>
    ))
  ) : (
    <p>No bans.</p>
  )

export const communityChangesForm = (logs: { what: string; at: string }[]): ReactNode => (
  <>
    <small>Owner updates still in Freecord history</small>
    {logs.map((l, i) => (
      <div key={i}>
        {l.what} <small>{l.at}</small>
      </div>
    ))}
  </>
)

export const peerForm = ({
  mode,
  privacy,
  room,
  selfKey,
  messageCount,
  maxSize,
  lastSync,
  warning,
}: {
  mode: string
  privacy: string
  room: string
  selfKey: string
  messageCount: number
  maxSize: number
  lastSync: string
  warning: string
}): ReactNode => (
  <>
    <p>
      {mode} · {privacy} community
    </p>
    <label>
      Community owner key<code>{room}</code>
    </label>
    <label>
      My verifying key<code>{selfKey}</code>
    </label>
    <p>
      {messageCount} visible records · {maxSize} bytes each
    </p>
    <small>
      Last sync {lastSync}. {warning} Restricted channels have separate keys.
    </small>
    <ActionButton act="reload" label="Refresh peer" icon="RefreshCw" />
  </>
)

export const removeChannelForm = (): ReactNode => <p>Messages remain in Freecord history.</p>

export const removeMessageForm = (): ReactNode => (
  <p>
    This operation updates Freecord. Others may retain copies. Uploaded chunks can remain in their file contract.
  </p>
)
