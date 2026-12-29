import { Fragment } from 'react'
import {
  ActionButton,
  AreaField,
  CheckField,
  IconList,
  SecretField,
  SecretWords,
  TextField,
} from '@freecord/ui/freecord/primitives'

export interface ContractTopic {
  kind: string
  slot: string
  rows: string | number
  version: string | number
  key: string
}

export function backupForm({ phrase, backup }: { phrase: string; backup: string }) {
  return (
    <>
      <p>
        <b>Write down these 24 words in order and keep them somewhere safe.</b> Anyone with these words can recover
        your identity.
      </p>
      <SecretWords phrase={phrase} label="24-word recovery phrase" />
      <textarea name="phrase" hidden readOnly defaultValue={phrase} />
      <label>
        Encrypted backup
        <textarea name="backup" rows={5} readOnly defaultValue={backup} />
      </label>
      <small>
        Never share your recovery phrase with anyone. The encrypted backup is protected by this phrase and contains no
        key in plaintext.
      </small>
      <ActionButton act="copy-key" label="Copy recovery phrase" icon="Copy" id={phrase} />
      <ActionButton act="copy-key" label="Copy backup" icon="Copy" id={backup} />
    </>
  )
}

export function identityNeedsRestore() {
  return (
    <p>
      This link uses an older vault format that cannot be opened automatically. Use <b>Open identity file</b> with your
      backup file.
    </p>
  )
}

export function recoverForm() {
  return (
    <>
      <SecretField label="Recovery phrase · 24 words" name="phrase" />
      <small>Your identity is restored from your encrypted vault on Freenet. Never share these words.</small>
    </>
  )
}

export function restoreForm() {
  return (
    <>
      <input name="vault" type="file" />
      <SecretField label="Recovery phrase · 24 words (for v4 backups)" name="phrase" required={false} />
      <small>
        Choose a backup file, or leave it empty and enter only your recovery phrase to restore from Freenet. Version 3
        backups migrate automatically; new v4 backups also need their recovery phrase.
      </small>
    </>
  )
}

export function claimForm() {
  return <AreaField label="Private receipt" name="receipt" value="" max={2048} />
}

export function createIdentityForm() {
  return (
    <>
      <TextField label="Display name" name="nick" max={25} />
      <small>
        Your identity is your Freecord account. You can join or create communities later. Next, you will save a 24-word
        recovery phrase.
      </small>
    </>
  )
}

export function findCommunityForm() {
  return (
    <>
      <TextField label="Community owner key" name="owner" value="" max={48} />
      <small>Enter the owner key of a listed community. Ask the community for its key or invite link.</small>
    </>
  )
}

export function communityClosedNotice(description: string) {
  return (
    <>
      <p>{description}</p>
      <small>Applications closed.</small>
    </>
  )
}

export function applyCommunityForm(description: string) {
  return (
    <>
      <p>{description}</p>
      <TextField label="Your nickname" name="nick" />
      <AreaField label="Why do you want to join? Sent privately to the owner." name="note" value="" max={320} />
    </>
  )
}

export function receiptForm(receipt: string) {
  return (
    <>
      <AreaField label="Anyone holding this can claim your membership" name="code" value={receipt} max={2048} />
      <small>Keep this secret. Use Check application with this receipt after approval.</small>
      <ActionButton act="copy-key" label="Copy receipt" icon="Copy" id={receipt} />
    </>
  )
}

export function addCommunityForm() {
  return (
    <IconList
      items={[
        ['discover', 'Discover communities', 'Globe2'],
        ['new', 'Create a community', 'Plus'],
        ['join', 'Join with invite code', 'UserPlus'],
        ['directory', 'Find a community', 'Compass'],
      ]}
    />
  )
}

export function createCommunityForm(nickname: string) {
  return (
    <>
      <TextField label="Your nickname" name="nick" value={nickname} max={25} />
      <TextField label="Community name" name="name" />
      <CheckField label="Public community · anyone with the key may read" name="public" />
      <small>Encrypted by default. Communities are private unless made public.</small>
    </>
  )
}

export function joinCommunityForm(nickname: string, invite: string) {
  return (
    <>
      <TextField label="Your nickname" name="nick" value={nickname} max={25} />
      <AreaField label="Portable Freecord invite code" name="code" value={invite} max={20000} />
    </>
  )
}

export function contractsForm(topics: ContractTopic[]) {
  return (
    <>
      {topics.map((t, i) => (
        <Fragment key={i}>
          <small>
            {t.kind} / {t.slot} · {t.rows} records · policy {t.version}
          </small>
          <code>{t.key}</code>
        </Fragment>
      ))}
    </>
  )
}

export function joinInvitedCommunityForm(nickname: string) {
  return <TextField label="Nickname" name="nick" value={nickname} />
}

export function joinVoiceNotice() {
  return (
    <p>
      Direct WebRTC calls may reveal your IP to participants. Voice sessions are announced in this community. Signaling
      travels in Freecord DMs.
    </p>
  )
}
