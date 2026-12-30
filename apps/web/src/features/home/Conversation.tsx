import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChatBubble, ChatComposer, ChatDate, JumpToLatest } from '@freecord/ui/freecord/chat'
import { Empty } from '@freecord/ui/freecord/primitives'
import { useController } from '../../shared/controller-context.tsx'
import { color, day, esc, time } from '../../view.ts'
import { Banner } from './FriendsHome.tsx'
import {
  MAX_DM_BYTES,
  avatarIndexFor,
  bytesLength,
  conversationFor,
  type HomeMessage,
} from './model.ts'

export function Conversation() {
  const c = useController()
  const g = c.g
  const peer = c.gPeer
  const name = c.homePeerName(peer)
  const conversation = conversationFor(g, peer)
  const messages = conversation?.messages || []
  const blocked = !!g?.blocked.has(peer)
  const bytes = bytesLength(c.gDraft)
  const tooLong = bytes > MAX_DM_BYTES
  const disabled = c.gSending || blocked || tooLong
  const listRef = useRef<HTMLDivElement>(null)
  const lastId = messages.at(-1)?.id || ''
  const selfKey = g?.selfKey || ''
  const selfName = g?.displayName?.trim() || 'You'
  const [atEnd, setAtEnd] = useState(true)
  const [unread, setUnread] = useState(0)
  const prevListRef = useRef({ peer, length: messages.length, lastId })

  useEffect(() => {
    const el = listRef.current
    if (!el) return
    const read = () => {
      const end = el.scrollHeight - el.scrollTop - el.clientHeight <= 80
      setAtEnd((prev) => (prev === end ? prev : end))
      if (end) setUnread((n) => (n === 0 ? n : 0))
    }
    read()
    el.addEventListener('scroll', read, { passive: true })
    return () => el.removeEventListener('scroll', read)
  }, [peer])

  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    const prev = prevListRef.current
    if (prev.peer !== peer) {
      prevListRef.current = { peer, length: messages.length, lastId }
      el.scrollTop = el.scrollHeight
      setAtEnd(true)
      setUnread(0)
      return
    }
    if (messages.length === prev.length) return
    const appended =
      messages.length > prev.length &&
      (prev.length === 0 || messages[prev.length - 1]?.id === prev.lastId)
    prevListRef.current = { peer, length: messages.length, lastId }
    if (!appended) return
    const added = messages.slice(prev.length)
    const own = added.some((message) => message.dir === 'out')
    if (prev.length === 0 || own || atEnd) {
      el.scrollTop = el.scrollHeight
      if (own) setUnread(0)
    } else {
      setUnread((n) => n + added.filter((message) => message.dir === 'in').length)
    }
  }, [messages, peer, atEnd, lastId])

  const jumpToLatest = () => {
    const el = listRef.current
    if (!el) return
    const reduce =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ top: el.scrollHeight, behavior: reduce ? 'auto' : 'smooth' })
  }

  const submit = () => {
    if (disabled || !c.gDraft.trim()) return
    c.sendGlobal().catch((e: unknown) => c.error(e))
  }

  const rows: { message: HomeMessage; date?: string }[] = []
  let lastDay = ''
  for (const message of messages) {
    const label = message.t ? day(message.t) : ''
    const date = label && lastDay !== label ? (label === day(Date.now()) ? 'Today' : label) : undefined
    if (label) lastDay = label
    rows.push({ message, date })
  }

  const authorKey = (message: HomeMessage) => (message.dir === 'out' ? selfKey : peer)
  const authorName = (message: HomeMessage) => (message.dir === 'out' ? selfName : name)
  const hue = (key: string) => color[avatarIndexFor(key) % color.length]

  return (
    <div className="flex h-full min-h-0 flex-col">
      {c.gActionError ? (
        <div className="px-20 pt-12">
          <Banner text={c.gActionError} title={c.gActionErrorTitle} dismissible />
        </div>
      ) : null}
      <div
        id="g-conversation"
        ref={listRef}
        role="log"
        aria-label={'Conversation with ' + name}
        aria-live="polite"
        className="min-h-0 flex-1 overflow-y-auto pb-12 pt-6 [scrollbar-gutter:stable]"
      >
        {rows.length ? (
          rows.map(({ message, date }) => {
            const key = authorKey(message)
            return (
              <Fragment key={message.id}>
                {date ? <ChatDate>{date}</ChatDate> : null}
                <ChatBubble
                  id={`g${message.id}`}
                  pinned={false}
                  authorKey={key}
                  authorName={authorName(message)}
                  authorHue={hue(key)}
                  authorIndex={avatarIndexFor(key)}
                  isOwner={false}
                  timestampTitle={message.t ? new Date(message.t).toLocaleString() : ''}
                  timestampLabel={message.t ? time(message.t) : ''}
                  edited={false}
                  saved={false}
                  contentHtml={esc(message.text)}
                  media={{}}
                  invite={false}
                  dm
                  interactive={false}
                />
              </Fragment>
            )
          })
        ) : (
          <Empty
            icon="MessageCircle"
            head="No messages yet"
            info={blocked ? 'You blocked this user.' : 'Send the first message to ' + name + '.'}
          />
        )}
        <JumpToLatest visible={!atEnd} unread={unread} onJump={jumpToLatest} />
      </div>
      <ChatComposer
        note={
          <p className="mb-7 text-xs text-sub">
            Direct messages are text only · attachments are not supported · {bytes} / {MAX_DM_BYTES} bytes
          </p>
        }
        input={
          <textarea
            id="g-draft"
            rows={1}
            aria-label="Message"
            placeholder={blocked ? 'You blocked this user' : 'Message ' + name}
            value={c.gDraft}
            disabled={c.gSending || blocked}
            onChange={(e) => c.setGlobalDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                submit()
              }
            }}
            className="min-h-26 max-h-[145px] min-w-0 flex-1 resize-none bg-transparent px-5 py-2 text-base leading-base text-text outline-none disabled:opacity-disabled max-mobile:text-xl"
          />
        }
        send={{
          act: 'g-send',
          label: 'Send',
          disabled: blocked || tooLong,
          loading: c.gSending,
        }}
        footer={
          tooLong ? (
            <p role="alert" className="mt-6 text-sm text-red">
              Message is {bytes - MAX_DM_BYTES} bytes over the limit.
            </p>
          ) : null
        }
      />
    </div>
  )
}
