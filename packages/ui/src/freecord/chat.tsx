import type { CSSProperties, ReactNode } from 'react'
import { Avatar } from './avatar'
import { ActionButton, Empty, Icon, IconButton, useAct } from './primitives'

/** Pre-escaped rich text produced by the app's `rich()` grammar (the only allowed HTML injection point). */
export function RichText({ html, className }: { html: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

export type ChatFile = {
  url: string
  name: string
  media?: boolean
  image?: boolean
  mime?: string
  sizeLabel?: string
}

function fileMeta(file: ChatFile): string {
  const ext = /\.([A-Za-z0-9]{1,8})$/.exec(file.name)?.[1]
  return [file.sizeLabel, ext ? ext.toUpperCase() + ' file' : ''].filter(Boolean).join(' · ')
}

const FILE_CARD =
  'file group my-10 inline-flex max-w-full items-center gap-12 rounded-5xl border border-border bg-surface p-12 text-left align-top transition-colors hover:border-purple'

function FileCardBody({ file, meta }: { file: ChatFile; meta: string }) {
  return (
    <>
      <span
        className="grid h-36 w-36 flex-none place-items-center rounded-3xl bg-field text-highlight"
        aria-hidden="true"
      >
        <Icon name="FileText" size={18} />
      </span>
      <span className="flex min-w-0 flex-auto flex-col gap-2">
        <span className="min-w-0 break-words text-md font-medium leading-content text-text" title={file.name}>
          {file.name}
        </span>
        {meta ? <span className="min-w-0 break-words text-sm tabular-nums text-sub">{meta}</span> : null}
      </span>
      <span
        className="grid h-32 w-32 flex-none place-items-center rounded-2xl bg-field text-sub transition-colors group-hover:bg-tint group-hover:text-highlight"
        aria-hidden="true"
      >
        <Icon name="Download" size={16} />
      </span>
    </>
  )
}

export function Media({
  id,
  art,
  file,
  unavailable = false,
  unavailableText,
}: {
  id: string
  art?: boolean
  file?: ChatFile | null
  unavailable?: boolean
  unavailableText?: string
}) {
  const bind = useAct()
  if (art)
    return (
      <button {...bind('preview', id)} className="picture">
        <img src="/field.svg" alt="Dusk across a violet mountain lake" />
      </button>
    )
  if (!file)
    return unavailable ? (
      <span className="my-10 inline-flex max-w-full items-center gap-8 rounded-3xl border border-border bg-surface px-12 py-9 text-sm text-sub">
        <Icon name="TriangleAlert" size={15} />
        <span className="min-w-0 break-words">{unavailableText || 'Attachment unavailable right now'}</span>
      </span>
    ) : null
  if (file.image && file.url)
    return (
      <button
        {...bind('preview', id)}
        className="picture group my-10 block w-fit max-w-[min(560px,100%)] cursor-zoom-in overflow-hidden rounded-5xl border border-border bg-surface transition-colors hover:border-purple"
      >
        <img
          src={file.url}
          alt={file.name}
          className="block h-auto max-h-[min(420px,70vh)] w-auto max-w-full object-contain"
        />
      </button>
    )
  if (file.url.startsWith('data:image/'))
    return (
      <button {...bind('preview', id)} className="picture">
        <img src={file.url} alt={file.name} />
      </button>
    )
  if (file.url.startsWith('data:audio/')) return <audio controls preload="metadata" src={file.url} />
  const meta = fileMeta(file)
  const label = meta ? `, ${meta}` : ''
  if (file.media)
    return (
      <button
        {...bind('preview', id)}
        className={FILE_CARD}
        aria-label={`Open ${file.name}${label}`}
        title="Open attachment"
      >
        <FileCardBody file={file} meta={meta} />
      </button>
    )
  return (
    <a
      href={file.url}
      className={FILE_CARD}
      download={file.name}
      aria-label={`Download ${file.name}${label}`}
      title="Download attachment"
    >
      <FileCardBody file={file} meta={meta} />
    </a>
  )
}

export type PollData = {
  event?: string | number | null
  options?: string[] | null
  deadline?: string | number | null
  counts?: number[]
  total?: number
  chosen?: number | null
}

export function Poll({ id, event, options, deadline, counts = [], total = 0, chosen = null }: PollData & { id: string }) {
  const bind = useAct()
  if (!options) return null
  const expired = !!deadline && Number(deadline) < Date.now()
  return (
    <div className="poll">
      {event ? (
        <div className="row">
          <Icon name="Calendar" />
          {new Date(event).toLocaleString()}
        </div>
      ) : null}
      {options.map((o, i) => (
        <button
          key={i}
          className={chosen === i ? 'voted' : ''}
          {...bind('vote', id)}
          data-option={i}
          disabled={expired}
          style={{ '--share': `${(100 * (counts[i] ?? 0)) / (total || 1)}%` } as CSSProperties}
        >
          <span>{o}</span>
          <b>{counts[i] ?? 0}</b>
        </button>
      ))}
      <small>
        {total} votes {expired ? ' · Closed' : deadline ? ' · Closes ' + new Date(deadline).toLocaleString() : ''}
      </small>
    </div>
  )
}

export type ChatQuote = { id: string; author: string; text: string }
export type ChatReaction = { emoji: string; count: number | string; mine: boolean }

export function ChatBubble({
  id,
  pinned,
  quote,
  authorKey,
  authorName,
  authorHue,
  authorIndex,
  isOwner,
  timestampTitle,
  timestampLabel,
  edited,
  saved,
  contentHtml,
  media,
  poll,
  invite,
  reactions,
  thread,
  dm,
  flash,
  interactive = true,
}: {
  id: string
  pinned: boolean
  quote?: ChatQuote | null
  authorKey: string
  authorName: string
  authorHue: string
  authorIndex: number
  isOwner: boolean
  timestampTitle: string
  timestampLabel: string
  edited: boolean
  saved: boolean
  contentHtml: string
  media: { art?: boolean; file?: ChatFile | null; unavailable?: boolean; unavailableText?: string }
  poll?: PollData
  invite: boolean
  reactions?: ChatReaction[]
  thread?: { label: string }
  dm: boolean
  flash?: boolean
  interactive?: boolean
}) {
  const bind = useAct()
  return (
    <article id={`p${id}`} className={`post ${pinned ? 'pinned' : ''} ${flash ? 'flash' : ''}`}>
      {quote ? (
        interactive ? (
          <button {...bind('jump', quote.id)} className="quote">
            <Icon name="Reply" size={13} />
            <b>{quote.author}</b> {quote.text}
          </button>
        ) : (
          <div className="quote">
            <Icon name="Reply" size={13} />
            <b>{quote.author}</b> {quote.text}
          </div>
        )
      ) : null}
      <div className="body">
        <Avatar id={authorKey} name={authorName} index={authorIndex} interactive={interactive} />
        <div className="bodytext">
          <div className="by">
            {interactive ? (
              <button {...bind('person', authorKey)} style={{ color: authorHue }}>
                {authorName}
              </button>
            ) : (
              <span
                className="text-base font-bold [overflow-wrap:anywhere] theme-light:brightness-[0.64]"
                style={{ color: authorHue }}
              >
                {authorName}
              </span>
            )}
            {isOwner ? <Icon name="Crown" size={14} /> : null}
            <time title={timestampTitle}>{timestampLabel}</time>
            {edited ? <small>edited</small> : null}
            {pinned ? <Icon name="Pin" size={13} /> : null}
            {saved ? <Icon name="Bookmark" size={14} /> : null}
          </div>
          <RichText className="content" html={contentHtml} />
          <Media id={id} {...media} />
          {poll ? <Poll id={id} {...poll} /> : null}
          {invite ? <ActionButton act="accept-dm" label="Accept invitation" icon="UserPlus" id={id} /> : null}
          {reactions && reactions.length ? (
            <div className="reactions">
              {reactions.map((r) => (
                <button
                  key={r.emoji}
                  {...bind('react', id)}
                  data-emoji={r.emoji}
                  className={`reaction ${r.mine ? 'mine' : ''}`}
                >
                  {r.emoji} <span>{r.count}</span>
                </button>
              ))}
              <IconButton act="react-picker" icon="SmilePlus" label="Add reaction" id={id} size={15} />
            </div>
          ) : null}
          {thread ? <ActionButton act="thread" label={thread.label} icon="MessagesSquare" id={id} className="thread" /> : null}
        </div>
      </div>
      {interactive ? (
        <div className="tools">
          {!dm ? (
            <>
              <IconButton act="react-picker" icon="SmilePlus" label="React" id={id} />
              <IconButton act="reply" icon="Reply" label="Reply" id={id} />
              <IconButton act="thread" icon="MessagesSquare" label="Thread" id={id} />
            </>
          ) : null}
          <IconButton act="post-menu" icon="Ellipsis" label="Message actions" id={id} />
        </div>
      ) : null}
    </article>
  )
}

export function ChatDate({ children }: { children: ReactNode }) {
  return (
    <div className="date">
      <span>{children}</span>
    </div>
  )
}

export function ChatRibbon({ channelName }: { channelName: string }) {
  return (
    <div className="ribbon">
      <ActionButton act="back" label={`Back to ${channelName}`} icon="ArrowLeft" /> Thread
    </div>
  )
}

export function ChatJoin({
  icon,
  name,
  action,
}: {
  icon: string
  name: string
  action: { act: string; label: string; icon: string; id: string; className: string }
}) {
  return (
    <div className="join">
      <Icon name={icon} size={26} />
      <h3>{name}</h3>
      <ActionButton act={action.act} label={action.label} icon={action.icon} id={action.id} className={action.className} />
    </div>
  )
}

export function ChatEmpty({ icon, name, topic }: { icon: string; name: string; topic: string }) {
  return <Empty icon={icon} head={`Welcome to ${name}`} info={topic} />
}

/** Floating pill shown when a message list is scrolled away from the newest message. */
export function JumpToLatest({
  visible,
  unread,
  onJump,
}: {
  visible: boolean
  unread: number
  onJump: () => void
}) {
  const label = unread > 0 ? `${unread} new message${unread === 1 ? '' : 's'}` : 'Jump to latest'
  return (
    <div className="pointer-events-none sticky bottom-16 z-10 h-0" aria-hidden={!visible}>
      <div className="absolute inset-x-0 bottom-0 flex justify-center px-12">
        <button
          type="button"
          data-act="jump-latest"
          data-react="true"
          tabIndex={visible ? 0 : -1}
          onClick={onJump}
          aria-label={unread > 0 ? `Jump to latest, ${label}` : 'Jump to latest'}
          className={`inline-flex items-center gap-8 rounded-full border px-14 py-8 text-md font-medium shadow-floating transition-[opacity,translate,background-color,border-color,color] duration-200 ease-standard motion-reduce:transition-none ${
            visible
              ? 'pointer-events-auto translate-y-0 opacity-100'
              : 'pointer-events-none translate-y-4 opacity-0'
          } ${
            unread > 0
              ? 'border-purple bg-purple text-white hover:bg-accent hover:text-bg'
              : 'border-border bg-surface text-text hover:border-purple'
          }`}
        >
          <Icon name="ArrowDown" size={16} />
          <span className="tabular-nums">{label}</span>
        </button>
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {visible && unread > 0 ? label : ''}
      </span>
    </div>
  )
}

/** Pending attachment card shown above the draft box, with thumbnail and upload progress. */
export function AttachmentCard({
  name,
  sizeLabel,
  previewUrl,
  progress,
  cancelLabel = 'Remove attachment',
}: {
  name: string
  sizeLabel?: string
  previewUrl?: string
  progress?: number | null
  cancelLabel?: string
}) {
  const bind = useAct()
  const sending = progress != null
  const pct = Math.max(0, Math.min(100, progress ?? 0))
  const action = bind('cancel')
  return (
    <div className="mb-8 w-fit max-w-full min-w-[260px] rounded-2xl border border-border bg-surface p-10 pr-8 max-mobile:min-w-0">
      <div className="flex items-center gap-10">
        {previewUrl ? (
          <img src={previewUrl} alt="" className="h-48 w-48 flex-none rounded-xl object-cover" />
        ) : (
          <span
            className="grid h-48 w-48 flex-none place-items-center rounded-xl bg-field text-highlight"
            aria-hidden="true"
          >
            <Icon name="FileText" size={20} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-md font-medium leading-content text-text" title={name}>
            {name}
          </div>
          <div className="mt-2 flex items-center gap-4 text-sm tabular-nums text-sub" role="status">
            {sizeLabel ? <span>{sizeLabel}</span> : null}
            {sending ? (
              <span>
                · Uploading{pct > 0 ? ' ' + pct + '%' : '\u2026'}
              </span>
            ) : null}
          </div>
          {sending ? (
            <div
              className="mt-6 h-4 w-full overflow-hidden rounded-full bg-field"
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct > 0 ? pct : undefined}
            >
              <div
                className={`h-full rounded-full bg-purple transition-[width] duration-200 ${pct > 0 ? '' : 'w-1/3 animate-pulse'}`}
                style={pct > 0 ? { width: pct + '%' } : undefined}
              />
            </div>
          ) : null}
        </div>
        <button
          type="button"
          {...action}
          aria-label={cancelLabel}
          title={cancelLabel}
          disabled={!!action['data-loading']}
          className="grid h-28 w-28 flex-none place-items-center rounded-xl text-sub hover:bg-field hover:text-text"
        >
          <Icon name="X" size={16} />
        </button>
      </div>
    </div>
  )
}

/** Composer context row above the draft box (reply/edit/attachment states). */
export function ContextBar({
  text,
  icon,
  meta,
  cancel,
  cancelLabel = 'Cancel',
  tone = 'accent',
}: {
  text: string
  icon: string
  meta?: string
  cancel?: boolean
  cancelLabel?: string
  tone?: 'accent' | 'muted' | 'danger'
}) {
  const iconTone = { accent: 'text-highlight', muted: 'text-sub', danger: 'text-red' }[tone]
  return (
    <div className="mb-8 flex min-h-44 items-center gap-10 rounded-7xl border border-border bg-surface py-7 pl-9 pr-7">
      <span
        className={`grid h-30 w-30 flex-none place-items-center rounded-2xl bg-field ${iconTone}`}
        aria-hidden="true"
      >
        <Icon name={icon} size={16} />
      </span>
      <div role="status" className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-8 gap-y-2">
        <span className="min-w-0 break-words text-md font-medium leading-content text-text" title={text}>
          {text}
        </span>
        {meta ? <span className="flex-none text-sm tabular-nums text-sub">{meta}</span> : null}
      </div>
      {cancel ? (
        <IconButton
          act="cancel"
          icon="X"
          label={cancelLabel}
          size={16}
          className="h-30 w-30 flex-none rounded-xl text-sub hover:bg-field hover:text-text"
        />
      ) : null}
    </div>
  )
}

export type ChatComposerAction = {
  act: string
  icon: string
  label: string
  size?: number
  disabled?: boolean
}

function ComposerIconButton({ act, icon, label, size = 19, disabled }: ChatComposerAction) {
  const bind = useAct()
  const action = bind(act)
  return (
    <button
      type="button"
      {...action}
      aria-label={label}
      title={label}
      disabled={disabled || !!action['data-loading']}
      className="h-32 w-32 flex-none text-sub hover:text-text max-mobile:w-28"
    >
      <Icon name={icon} size={size} />
    </button>
  )
}

function ComposerSendButton({
  act,
  label = 'Send',
  disabled,
  loading,
}: {
  act: string
  label?: string
  disabled?: boolean
  loading?: boolean
}) {
  const bind = useAct()
  const action = bind(act)
  const busy = !!loading || !!action['data-loading']
  return (
    <button
      type="button"
      {...action}
      aria-label={label}
      title={label}
      disabled={disabled || busy}
      data-loading={busy || undefined}
      aria-busy={busy || undefined}
      className="ml-4 h-36 w-36 flex-none rounded-3xl bg-purple text-white hover:bg-accent hover:text-bg disabled:opacity-disabled"
    >
      <Icon name="Send" size={18} />
    </button>
  )
}

/** Shared chat composer frame and action buttons for channels and Home DMs. */
export function ChatComposer({
  id,
  writeId,
  context,
  note,
  input,
  leading,
  trailing,
  send,
  footer,
}: {
  id?: string
  writeId?: string
  context?: ReactNode
  note?: ReactNode
  input: ReactNode
  leading?: ReactNode
  trailing?: ChatComposerAction[]
  send?: { act: string; label?: string; disabled?: boolean; loading?: boolean }
  footer?: ReactNode
}) {
  return (
    <div id={id} className="px-21 pb-20 pt-8 max-mobile:px-9 max-mobile:pb-12 max-mobile:pt-6">
      {context}
      {note}
      <div
        id={writeId}
        className="flex items-center gap-6 rounded-7xl border border-[color-mix(in_srgb,var(--sub)_12%,transparent)] bg-field px-11 py-10 focus-within:border-purple max-mobile:gap-3 max-mobile:p-6"
      >
        {leading}
        {input}
        {trailing?.map((item) => <ComposerIconButton key={item.act} {...item} />)}
        {send ? <ComposerSendButton {...send} /> : null}
      </div>
      {footer}
    </div>
  )
}
