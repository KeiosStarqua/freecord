import { Fragment, type ReactNode } from 'react'
import {
  ActionButton,
  AreaField,
  CheckField,
  IconList,
  SelectField,
  TextField,
  useAct,
} from '@freecord/ui/freecord/primitives'
import { color, emoji, face } from '../../view.ts'

type MenuItem = [string, string, string?, string?, string?]

const menuItems = (items: string[][]): MenuItem[] =>
  items.map(([act, label, icon, id, cls]): MenuItem => [act, label, icon, id, cls])

export const channelDialog = ({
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
}): ReactNode => (
  <>
    <TextField label="Name" name="name" value={name} max={32} />
    <TextField label="Category" name="group" value={group} max={30} />
    <TextField label="Topic" name="topic" value={topic} max={150} type="text" required={false} />
    {id === 'general' ? null : (
      <SelectField
        label="Channel type"
        name="type"
        options={['text', 'forum', 'voice', 'stage', 'announcement'].map((t): [string, string] => [t, t])}
        value={type}
      />
    )}
    <SelectField
      label="Slow mode in Freecord"
      name="slow"
      options={[
        ['0', 'Off'],
        ['5', '5 seconds'],
        ['30', '30 seconds'],
        ['300', '5 minutes'],
      ]}
      value={typeof slow === 'string' ? slow : undefined}
    />
    <SelectField
      label="Who can post in Freecord"
      name="write"
      options={[['', 'All eligible members'], ...roles.map((r): [string, string] => [r.id, r.name])]}
      value={write}
    />
    {id === 'general' ? null : (
      <SelectField
        label="Who can decrypt new messages"
        name="read"
        options={[['', 'Community'], ...roles.map((r): [string, string] => [r.id, r.name])]}
        value={read}
      />
    )}
    <small>
      Restricted channels use a separate key. Changes apply to future messages. Channel names and roles are visible
      within the community.
    </small>
    {existing ? <ActionButton act="page" label="Add a history page" icon="Plus" id={id} /> : null}
    {existing && id !== 'general' ? (
      <ActionButton act="remove-channel" label="Remove channel" icon="Trash2" id={id} className="danger" />
    ) : null}
  </>
)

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

export const preferencesForm = ({
  theme,
  density,
  presence,
  alerts,
  private: hidePreviews,
}: {
  theme: string
  density: boolean
  presence?: boolean
  alerts: boolean
  private?: boolean
}): ReactNode => (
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
    <CheckField label="Desktop alerts while in background" name="alerts" checked={alerts} />
    <CheckField label="Hide notification previews" name="private" checked={hidePreviews} />
    <ActionButton act="help" label="Keyboard & commands" icon="Keyboard" />
  </>
)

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

export const previewForm = ({ url, name }: { url: string; name: string }): ReactNode => (
  <>
    <img className="full" alt="Preview" src={url} />
    <a href={url} download={name}>
      Save image
    </a>
  </>
)

export const mediaPreviewForm = ({ url, name, mime }: { url: string; name: string; mime: string }): ReactNode => (
  <>
    {mime.startsWith('image/') ? (
      <img className="full" alt="Preview" src={url} />
    ) : mime.startsWith('audio/') ? (
      <audio controls preload="metadata" src={url} />
    ) : mime.startsWith('video/') ? (
      <video controls preload="metadata" src={url} />
    ) : null}
    <a href={url} download={name}>
      Download {name}
    </a>
  </>
)

export const addToMessageForm = (items: string[][]): ReactNode => <IconList items={menuItems(items)} />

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
