import { Fragment, useState, type ReactNode } from 'react'
import { Switch } from '@freecord/ui/components/arc/switch/switch'
import {
  ActionButton,
  AreaField,
  CheckField,
  Icon,
  IconList,
  SelectField,
  TextField,
  useAct,
} from '@freecord/ui/freecord/primitives'
import { color, emoji, face } from '../../view.ts'
import { useModalSubmitDisabled } from '../../features/modal/Modal.tsx'
import type { DebugInfo } from '../../debug.ts'
import { DebugPanel } from './debug.tsx'

type MenuItem = [string, string, string?, string?, string?]

const menuItems = (items: string[][]): MenuItem[] =>
  items.map(([act, label, icon, id, cls]): MenuItem => [act, label, icon, id, cls])

const CHANNEL_TYPES = [
  {
    value: 'text',
    label: 'Text',
    icon: 'Hash',
    description: 'Send messages, images, GIFs, emoji, opinions, and puns',
  },
  {
    value: 'voice',
    label: 'Voice',
    icon: 'Volume2',
    description: 'Hang out together with voice, video, and screen share',
  },
  {
    value: 'forum',
    label: 'Forum',
    icon: 'MessagesSquare',
    description: 'Create a space for organized discussions',
  },
  {
    value: 'announcement',
    label: 'Announcement',
    icon: 'Megaphone',
    description: 'Share updates that only moderators and leaders can post',
  },
  {
    value: 'stage',
    label: 'Stage',
    icon: 'Radio',
    description: 'Host talks and interviews with speakers and an audience',
  },
]

const TYPE_VALUES = CHANNEL_TYPES.map((t) => t.value)
const fieldLabel = 'flex flex-col gap-8 text-md font-semibold text-text'
const fieldBase =
  'w-full rounded-2xl border border-border bg-rail text-base font-normal text-text placeholder:text-sub focus:border-accent focus:outline-none focus:ring-2 focus:ring-tint'
const fieldControl = `${fieldBase} px-12 py-10`

function ChannelForm({
  existing,
  id,
  name,
  group,
  topic,
  type,
  slow,
  write,
  read,
  roles,
}: {
  existing: boolean
  id: string
  name?: string
  group?: string
  topic?: string
  type?: string
  slow?: string | number
  write?: string
  read?: string
  roles: { id: string; name: string }[]
}): ReactNode {
  const isGeneral = id === 'general'
  const [channelName, setChannelName] = useState(name || '')
  const [channelType, setChannelType] = useState(
    isGeneral || !type || !TYPE_VALUES.includes(type) ? 'text' : type,
  )
  const [isPrivate, setIsPrivate] = useState(!!read && !isGeneral)
  const [readRole, setReadRole] = useState(read || '')
  const [writeRole, setWriteRole] = useState(write || '')
  const [emojiOpen, setEmojiOpen] = useState(false)
  const privateReady = !isPrivate || roles.some((r) => r.id === readRole)
  useModalSubmitDisabled(!channelName.trim() || !privateReady)

  const selectedType = CHANNEL_TYPES.find((t) => t.value === channelType) || CHANNEL_TYPES[0]
  const insertEmoji = (value: string) => {
    setChannelName((current) => (current.length + value.length <= 32 ? current + value : current))
    setEmojiOpen(false)
  }
  const togglePrivate = (next: boolean) => {
    if (next && !readRole && roles[0]) setReadRole(roles[0].id)
    setIsPrivate(next)
  }

  return (
    <div className="flex flex-col gap-20">
      {isGeneral ? (
        <p className="text-md leading-content text-sub">General is the community's main text channel.</p>
      ) : (
        <div className="flex flex-col gap-8">
          <span id="channel-type-label" className="text-md font-semibold text-text">
            Channel Type
          </span>
          <div role="radiogroup" aria-labelledby="channel-type-label" className="flex flex-col gap-4">
            {CHANNEL_TYPES.map((option) => {
              const selected = channelType === option.value
              return (
                <label
                  key={option.value}
                  className={`group -mx-10 flex cursor-pointer flex-row items-start gap-12 rounded-2xl px-10 py-8 transition-colors focus-within:ring-2 focus-within:ring-tint ${
                    selected ? 'bg-tint/30' : 'hover:bg-field/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="type"
                    value={option.value}
                    checked={selected}
                    onChange={() => setChannelType(option.value)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`mt-3 flex h-18 w-18 flex-none items-center justify-center rounded-full border-2 ${
                      selected ? 'border-purple bg-purple' : 'border-sub/60'
                    }`}
                  >
                    {selected ? <span className="h-6 w-6 rounded-full bg-white" /> : null}
                  </span>
                  <span className="mt-1 flex text-sub group-hover:text-text" aria-hidden="true">
                    <Icon name={option.icon} size={20} />
                  </span>
                  <span className="flex min-w-0 flex-col gap-2">
                    <span className="text-base font-semibold leading-base text-text">{option.label}</span>
                    <span className="text-md font-normal leading-content text-sub">{option.description}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      )}
      {isGeneral ? <input type="hidden" name="type" value="text" /> : null}

      <div className="flex flex-col gap-8">
        <label htmlFor="channel-name" className="text-md font-semibold text-text">
          Channel Name
        </label>
        <div
          className="relative"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEmojiOpen(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEmojiOpen(false)
          }}
        >
          <span className="pointer-events-none absolute left-12 top-1/2 flex -translate-y-1/2 text-sub" aria-hidden="true">
            <Icon name={selectedType.icon} size={18} />
          </span>
          <input
            id="channel-name"
            name="name"
            value={channelName}
            onChange={(e) => setChannelName(e.target.value)}
            maxLength={32}
            required
            autoFocus
            autoComplete="off"
            placeholder="new-channel"
            className={`${fieldBase} py-11 pl-38 pr-44`}
          />
          <button
            type="button"
            aria-label="Insert emoji"
            aria-expanded={emojiOpen}
            onClick={() => setEmojiOpen((open) => !open)}
            className="absolute right-8 top-1/2 flex h-30 w-30 -translate-y-1/2 items-center justify-center rounded-xl bg-transparent p-0 text-sub hover:bg-field hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Icon name="Smile" size={18} />
          </button>
          {emojiOpen ? (
            <div
              role="group"
              aria-label="Emoji"
              className="absolute right-0 top-full z-10 mt-6 grid w-[216px] grid-cols-6 gap-2 rounded-2xl border border-border bg-surface p-8 shadow-dialog"
            >
              {emoji.slice(0, 24).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-label={'Insert ' + value}
                  onClick={() => insertEmoji(value)}
                  className="flex h-30 w-30 items-center justify-center rounded-lg bg-transparent p-0 text-2xl hover:bg-field"
                >
                  {value}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {isGeneral ? null : (
        <div className="flex flex-col gap-12">
          <div className="flex items-start justify-between gap-16">
            <div className="flex min-w-0 items-start gap-10">
              <span className="mt-2 flex text-sub" aria-hidden="true">
                <Icon name="Lock" size={16} />
              </span>
              <div className="flex min-w-0 flex-col gap-4">
                <span className="text-base font-semibold leading-base text-text">Private Channel</span>
                <p className="text-md font-normal leading-content text-sub">
                  {roles.length
                    ? 'Only selected roles will be able to view this channel.'
                    : 'Create a role in Roles & moderation to restrict a channel.'}
                </p>
              </div>
            </div>
            <Switch
              checked={isPrivate}
              onCheckedChange={togglePrivate}
              disabled={!roles.length}
              aria-label="Private Channel"
              className="shrink-0 bg-transparent p-0 font-normal"
            />
            <input type="hidden" name="private" value={isPrivate ? '1' : ''} />
          </div>
          {isPrivate ? (
            <label className={fieldLabel}>
              Who can view
              <select
                name="read"
                value={readRole}
                onChange={(e) => setReadRole(e.target.value)}
                className={fieldControl}
                required
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <input type="hidden" name="read" value="" />
          )}
        </div>
      )}

      <details className="group rounded-2xl border border-border bg-rail/40">
        <summary className="flex cursor-pointer list-none items-center justify-between px-12 py-10 text-md font-semibold text-sub hover:text-text [&::-webkit-details-marker]:hidden">
          More options
          <span className="flex transition-transform group-open:rotate-180" aria-hidden="true">
            <Icon name="ChevronDown" size={16} />
          </span>
        </summary>
        <div className="flex flex-col gap-14 border-t border-border p-12">
          <label className={fieldLabel}>
            Category
            <input name="group" defaultValue={group || 'Community'} maxLength={30} className={fieldControl} />
          </label>
          <label className={fieldLabel}>
            Topic
            <input
              name="topic"
              type="text"
              defaultValue={topic || ''}
              maxLength={150}
              placeholder="What is this channel about?"
              className={fieldControl}
            />
          </label>
          <label className={fieldLabel}>
            Slow mode
            <select name="slow" defaultValue={slow == null ? '0' : String(slow)} className={fieldControl}>
              {[
                ['0', 'Off'],
                ['5', '5 seconds'],
                ['30', '30 seconds'],
                ['300', '5 minutes'],
              ].map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className={fieldLabel}>
            Who can post
            <select
              name="write"
              value={writeRole}
              onChange={(e) => setWriteRole(e.target.value)}
              className={fieldControl}
            >
              <option value="">All eligible members</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm font-normal leading-content text-sub">
            Restricted channels use a separate key. Changes apply to future messages. Channel names and roles are
            visible within the community.
          </p>
          {existing ? (
            <div className="flex flex-wrap gap-8">
              <ActionButton act="page" label="Add a history page" icon="Plus" id={id} />
              {id !== 'general' ? (
                <ActionButton act="remove-channel" label="Remove channel" icon="Trash2" id={id} className="danger" />
              ) : null}
            </div>
          ) : null}
        </div>
      </details>
    </div>
  )
}

export const channelDialog = (props: {
  existing: boolean
  id: string
  name?: string
  group?: string
  topic?: string
  type?: string
  slow?: string | number
  write?: string
  read?: string
  roles: { id: string; name: string }[]
}): ReactNode => <ChannelForm {...props} />

export const communityMenuForm = (items: string[][]): ReactNode => <IconList items={menuItems(items)} />

export const memberProfileForm = ({
  memberId,
  status,
  bio,
  memberKey,
  items,
}: {
  memberId: string
  status?: string
  bio?: string
  memberKey: string
  items: string[][]
}): ReactNode => (
  <>
    <small>
      {memberId} · {status || 'Member'}
    </small>
    <p>{bio}</p>
    <code>{memberKey}</code>
    <IconList items={menuItems(items)} />
  </>
)

export const profileForm = ({
  avatar,
  nickname,
  bio,
  status,
  seed,
}: {
  avatar: number
  nickname: string
  bio?: string
  status?: string
  seed: string
}): ReactNode => (
  <>
    {[
      { label: 'Female', offset: 0 },
      { label: 'Male', offset: color.length },
    ].map(({ label, offset }) => (
      <Fragment key={label}>
        <small>{label}</small>
        <div className="faces">
          {color.map((_, i) => {
            const value = offset + i
            return (
              <label
                key={value}
                dangerouslySetInnerHTML={{
                  __html: `<input type="radio" name="avatar" value="${value}" aria-label="${label} avatar ${i + 1}"${avatar === value ? ' checked' : ''}>${face(value, seed)}`,
                }}
              />
            )
          })}
        </div>
      </Fragment>
    ))}
    <TextField label="Nickname" name="nick" value={nickname} max={30} />
    <TextField label="About me" name="bio" value={bio} max={100} type="text" required={false} />
    <SelectField
      label="Status shared with this community"
      name="status"
      options={['Available', 'Away', 'Busy', 'Invisible'].map((t): [string, string] => [t, t])}
      value={status}
    />
    <small>Saved as a Freecord profile message visible to members. Avatars are generated from your identity; pick a female or male style. Status is manual.</small>
  </>
)

export const messageMenuForm = (items: string[][]): ReactNode => <IconList items={menuItems(items)} />

function EmojiButton({ act, id, emoji }: { act: string; id: string; emoji: string }) {
  const bind = useAct()
  return (
    <button type="button" {...bind(act, id)} data-emoji={emoji}>
      {emoji}
    </button>
  )
}

export const emojiPickerForm = ({ id, emotes }: { id: string; emotes: { name: string }[] }): ReactNode => {
  const act = id ? 'react' : 'insert'
  return (
    <>
      <div className="emoji">
        {emoji.map((x, i) => (
          <EmojiButton key={i} act={act} id={id} emoji={x} />
        ))}
      </div>
      {id
        ? null
        : emotes.map((e) => (
            <ActionButton key={e.name} act="emote" label={':' + e.name + ':'} icon="Smile" id={e.name} />
          ))}
    </>
  )
}

export const copyManuallyForm = (text: string): ReactNode => (
  <AreaField label="Select and copy" name="manual" value={text} max={20000} />
)

export const rpsGameForm = ({
  moves,
}: {
  moves: { name: string; move: string; result: string }[]
}): ReactNode => (
  <>
    <small>Open moves in this channel. Play again to change your move.</small>
    <IconList
      items={['rock', 'paper', 'scissors'].map((x): [string, string, string, string] => ['move', x, 'Gamepad2', x])}
    />
    {moves.map((x, i) => (
      <p key={i}>
        {x.name} · {x.move} {x.result}
      </p>
    ))}
  </>
)

export const soundboardForm = (): ReactNode => (
  <>
    <small>Plays into the call, including when your microphone is muted.</small>
    <IconList
      items={['bell', 'drop', 'jingle', 'ping'].map((x): [string, string, string, string] => ['tone', x, 'CirclePlay', x])}
    />
  </>
)

function PreferencesForm({
  theme,
  density,
  presence,
  presenceFriends,
  alerts,
  private: hidePreviews,
  debug,
  debugInfo,
}: {
  theme: string
  density: boolean
  presence?: boolean
  presenceFriends?: boolean
  alerts: boolean
  private?: boolean
  debug?: boolean
  debugInfo: DebugInfo
}): ReactNode {
  const [showDebug, setShowDebug] = useState(!!debug)
  return (
    <>
      <SelectField
        label="Color theme"
        name="theme"
        options={[
          ['dark', 'Midnight'],
          ['light', 'Daylight'],
          ['ink', 'Black'],
        ]}
        value={theme}
      />
      <CheckField label="Compact messages" name="density" checked={density} />
      <CheckField label="Share online status in the active community" name="presence" checked={presence} />
      <CheckField label="Share online presence with friends" name="presenceFriends" checked={presenceFriends} />
      <CheckField label="Desktop alerts while in background" name="alerts" checked={alerts} />
      <CheckField label="Hide notification previews" name="private" checked={hidePreviews} />
      <div className="flex flex-col gap-2">
        <label className="row">
          <input
            type="checkbox"
            name="debug"
            checked={showDebug}
            onChange={(e) => setShowDebug(e.target.checked)}
          />
          Debug details
        </label>
        <small className="pl-24 text-xs leading-content text-sub">
          Show contract IDs, policy versions, and message storage here and in the debug panel on the main
          screen.
        </small>
      </div>
      {showDebug ? (
        <div
          className="max-h-[58dvh] overflow-y-auto overscroll-contain rounded-2xl pr-4"
          tabIndex={0}
        >
          <DebugPanel info={debugInfo} />
        </div>
      ) : null}
      <ActionButton act="help" label="Keyboard & commands" icon="Keyboard" />
    </>
  )
}

export const preferencesForm = (props: {
  theme: string
  density: boolean
  presence?: boolean
  presenceFriends?: boolean
  alerts: boolean
  private?: boolean
  debug?: boolean
  debugInfo: DebugInfo
}): ReactNode => <PreferencesForm {...props} />

export const shortcutsForm = (): ReactNode => (
  <>
    <p>
      Ctrl / ⌘ + K · Search
      <br />
      Enter · Send
      <br />
      Shift + Enter · New line
      <br />
      Esc · Cancel or close panel
      <br />
      ↑ · Edit last post
    </p>
    <code>/poll /invite /event /roll /me /nick /search</code>
    <p>{'**bold** · *italic* · ~~deleted~~ · ||spoiler|| · `code`'}</p>
  </>
)

export const newGroupForm = ({ members }: { members: { key: string; name: string }[] }): ReactNode => (
  <>
    <TextField label="Group name" name="title" value="" />
    <small>Creates a new private Freecord community and sends individual invitations in this community.</small>
    {members.map((x) => (
      <CheckField key={x.key} label={x.name} name={'to-' + x.key} />
    ))}
  </>
)

export const sendInvitationForm = (options: [string, string][]): ReactNode => (
  <SelectField label="Community" name="other" options={options} />
)

const PreviewFooter = ({ url, name, detail }: { url: string; name: string; detail?: string }): ReactNode => (
  <div className="flex items-center justify-between gap-12">
    <span className="min-w-0 truncate text-sm text-sub" title={name}>
      {name}
      {detail ? ` · ${detail}` : ''}
    </span>
    <a
      href={url}
      download={name}
      aria-label={`Download ${name}`}
      className="inline-flex flex-none items-center gap-8 rounded-3xl bg-purple px-14 py-9 text-md font-medium text-white transition-colors hover:bg-accent hover:text-bg"
    >
      <Icon name="Download" size={16} />
      Download
    </a>
  </div>
)

export const previewForm = ({
  url,
  name,
  size,
}: {
  url: string
  name: string
  size?: string
}): ReactNode => (
  <div className="flex flex-col gap-12">
    <div className="grid max-h-[72dvh] place-items-center overflow-hidden rounded-2xl bg-field">
      <img className="max-h-[72dvh] w-full object-contain" alt={name} src={url} />
    </div>
    <PreviewFooter url={url} name={name} detail={size} />
  </div>
)

export const mediaPreviewForm = ({
  url,
  name,
  mime,
  size,
}: {
  url: string
  name: string
  mime: string
  size?: string
}): ReactNode => (
  <div className="flex flex-col gap-12">
    {mime.startsWith('image/') ? (
      <div className="grid max-h-[72dvh] place-items-center overflow-hidden rounded-2xl bg-field">
        <img className="max-h-[72dvh] w-full object-contain" alt={name} src={url} />
      </div>
    ) : mime.startsWith('video/') ? (
      <video controls preload="metadata" src={url} className="max-h-[68dvh] w-full rounded-2xl bg-field" />
    ) : mime.startsWith('audio/') ? (
      <div className="flex flex-col gap-10 rounded-2xl bg-field p-14">
        <div className="flex items-center gap-10">
          <span className="grid h-36 w-36 flex-none place-items-center rounded-xl bg-surface text-highlight" aria-hidden="true">
            <Icon name="AudioLines" size={18} />
          </span>
          <span className="min-w-0 flex-1 truncate text-md font-medium text-text" title={name}>
            {name}
          </span>
        </div>
        <audio controls preload="metadata" src={url} className="w-full" />
      </div>
    ) : (
      <div className="flex items-center gap-12 rounded-2xl bg-field p-14">
        <span className="grid h-48 w-48 flex-none place-items-center rounded-xl bg-surface text-highlight" aria-hidden="true">
          <Icon name="FileText" size={22} />
        </span>
        <div className="min-w-0">
          <div className="truncate text-md font-medium text-text" title={name}>
            {name}
          </div>
          <div className="mt-2 text-sm text-sub">{mime || 'File'}{size ? ` · ${size}` : ''}</div>
        </div>
      </div>
    )}
    <PreviewFooter url={url} name={name} detail={size} />
  </div>
)

export const customEmojiForm = ({ emotes }: { emotes: { name: string }[] }): ReactNode => (
  <>
    <TextField label="Short name" name="name" value="" max={16} />
    <input type="file" name="icon" accept="image/*" required />
    {emotes.map((e) => (
      <ActionButton key={e.name} act="drop-emote" label={'Remove :' + e.name + ':'} icon="Trash2" id={e.name} />
    ))}
  </>
)

export const pollEventForm = ({ poll }: { poll: boolean }): ReactNode => (
  <>
    <TextField label={poll ? 'Question' : 'Event name'} name="text" value="" max={160} />
    {poll ? (
      <>
        <AreaField label="Options · one per line" name="choices" value="" max={600} />
        <SelectField
          label="Close after"
          name="hours"
          options={[
            ['0', 'No deadline'],
            ['1', '1 hour'],
            ['24', '1 day'],
            ['168', '1 week'],
          ]}
        />
      </>
    ) : (
      <TextField label="Local date & time" name="date" value="" max={30} type="datetime-local" />
    )}
    <small>Votes are visible to community members.</small>
  </>
)

export const newDmForm = (candidates: { key: string; name: string }[]) => (
  <>
    {candidates.length ? (
      <IconList items={candidates.map((x): [string, string, string, string] => ['dm', x.name, 'MessageCircle', x.key])} />
    ) : (
      <p>Invite a member first.</p>
    )}
    <div className="mt-10 border-t border-border pt-10">
      <ActionButton act="group" label="New private group" icon="UserPlus" className="" />
    </div>
  </>
)
