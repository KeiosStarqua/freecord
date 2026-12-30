import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  AttachmentCard,
  ChatBubble,
  ChatDate,
  ChatEmpty,
  ChatJoin,
  ChatRibbon,
  ContextBar,
  JumpToLatest,
  type ChatReaction,
  type PollData,
} from '@freecord/ui/freecord/chat'
import MentionInput, {
  type MentionInputHandle,
  type MentionValue,
} from '@freecord/ui/components/arc/mention-input/mention-input'
import { Results } from '@freecord/ui/freecord/panel'
import { Screen } from '../../features/welcome/Screen.tsx'
import { formatFileSize } from '../../format.ts'
import { canPost } from '../../model.ts'
import { avatarIndex, cIcon, day, face, hue, nick, rich, role, time } from '../../view.ts'
import type { FreecordController } from '../controller.ts'

function pollData(p: any, self: string): PollData | undefined {
  if (!p.options) return undefined
  const votes = [...p.votes.values()] as number[]
  return {
    event: p.event || undefined,
    options: p.options,
    deadline: p.deadline || undefined,
    counts: p.options.map((_: string, i: number) => votes.filter((v) => v === i).length),
    total: p.votes.size,
    chosen: p.votes.get(self) ?? null,
  }
}

function bubbleProps(controller: FreecordController, p: any) {
  const m = controller.m
  const ref = p.reply_to
  const rr = ref && m.byMessage.get(ref.message_id)
  const count = m.posts.filter((x: any) => x.root === p.id).length
  const reactions: ChatReaction[] = Object.entries(p.reactions || {}).map(([emoji, n]: [string, any]) => ({
    emoji,
    count: n,
    mine: !!p.reactors?.[emoji]?.includes(m.me.member_id),
  }))
  const showThreadLink = !controller.thread && (count > 0 || controller.current().type === 'forum')
  return {
    id: p.id,
    pinned: m.space.pins.includes(p.id),
    quote: ref
      ? {
          id: ref.message_id,
          author: rr ? nick(m, rr.key) : ref.author,
          text: rr && !controller.local.blocked.includes(rr.key) ? rr.text.slice(0, 90) : 'Original unavailable',
        }
      : null,
    authorKey: p.key,
    authorName: nick(m, p.key),
    authorHue: hue(m, p.key),
    authorIndex: avatarIndex(m, p.key),
    isOwner: p.key === m.owner,
    timestampTitle: new Date(p.timestamp).toLocaleString(),
    timestampLabel: time(p.timestamp),
    edited: !!p.edited,
    saved: controller.local.saved.includes(p.id),
    contentHtml: rich(p.text, m),
    media: {
      art: !!p.art,
      file: p.file ?? null,
      unavailable: !!p.data?.file?.parts || (!!p.media && !!p.mediaError),
      unavailableText: p.mediaError
        ? p.mediaError === 'MANIFEST_UNAVAILABLE'
          ? 'Manifest unavailable right now'
          : p.mediaError === 'KEY_UNAVAILABLE'
            ? 'Key unavailable'
            : p.mediaError === 'INSUFFICIENT_SHARDS'
              ? 'Cannot recover from available copies'
              : 'File unavailable right now'
        : undefined,
    },
    poll: pollData(p, m.self),
    invite: !!p.invite,
    reactions: reactions.length ? reactions : undefined,
    thread: showThreadLink ? { label: count ? `${count} replies` : 'Start discussion' } : undefined,
    dm: !!p.dm,
  }
}

export function DraftInput({ controller }: { controller: FreecordController }) {
  const input = useRef<MentionInputHandle>(null)
  const [value, setValue] = useState<MentionValue>(() => ({ text: controller.draftValue, mentions: [] }))
  if (value.text !== controller.draftValue) setValue({ text: controller.draftValue, mentions: [] })

  useLayoutEffect(() => {
    controller.draftEl = input.current?.textarea ?? null
    return () => {
      controller.draftEl = null
    }
  }, [controller])

  const m = controller.m
  const people = m
    ? m.members.map((u: any) => ({
        id: u.verifying_key,
        name: nick(m, u.verifying_key),
        role: u.verifying_key === m.owner ? 'Owner' : role(m, u.verifying_key)?.name,
        avatarNode: (
          <span
            className="block h-full w-full"
            dangerouslySetInnerHTML={{ __html: face(avatarIndex(m, u.verifying_key), u.verifying_key) }}
          />
        ),
      }))
    : []

  return (
    <div
      className="min-w-0 flex-1"
      onKeyDown={(e) => {
        if (!e.nativeEvent.defaultPrevented) controller.draftKeyDown(e.nativeEvent as any)
      }}
      onPaste={(e) => {
        controller.draftPaste(e.nativeEvent).catch((err: unknown) => controller.error(err))
      }}
    >
      <MentionInput
        ref={input}
        id="draft"
        bare
        maxLength={10000}
        maxRows={6}
        aria-label="Message"
        placeholder={controller.draftPlaceholder}
        disabled={controller.draftDisabled}
        value={value}
        people={people}
        onChange={(next) => {
          setValue(next)
          controller.draftInput(next.text)
        }}
      />
    </div>
  )
}

const MESSAGE_PAGE = 50
const LOAD_EARLIER_DISTANCE = 160
const END_THRESHOLD = 80

type ChatRow =
  | { key: string; kind: 'post'; post: any; date?: string }
  | { key: string; kind: 'empty'; icon: string; name: string; topic: string }

function estimateRow(row: ChatRow | undefined): number {
  if (row?.kind === 'post') return row.date ? 132 : 96
  return 180
}

function ChatList({
  controller,
  scrollRef,
}: {
  controller: FreecordController
  scrollRef: RefObject<HTMLElement | null>
}) {
  const m = controller.m
  const c = controller.current()
  const call = ['voice', 'stage'].includes(c.type)
  const list = controller.posts().filter(
    (p: any) =>
      !p.join &&
      p.channel === controller.dest &&
      (controller.thread ? p.id === controller.thread || p.root === controller.thread : !p.root),
  )
  const viewKey = [controller.room, controller.dest, controller.thread].join(':')
  const [view, setView] = useState(viewKey)
  const [visibleStart, setVisibleStart] = useState(() => Math.max(0, list.length - MESSAGE_PAGE))
  const [flashId, setFlashId] = useState('')
  const [atEnd, setAtEnd] = useState(true)
  const [unread, setUnread] = useState(0)
  if (view !== viewKey) {
    setView(viewKey)
    setVisibleStart(Math.max(0, list.length - MESSAGE_PAGE))
    setFlashId('')
    setAtEnd(true)
    setUnread(0)
  }
  const [headerHeight, setHeaderHeight] = useState(0)
  const headerObserver = useRef<ResizeObserver | null>(null)
  const headerRef = useCallback((node: HTMLDivElement | null) => {
    headerObserver.current?.disconnect()
    headerObserver.current = null
    if (!node) {
      setHeaderHeight(0)
      return
    }
    const update = () => setHeaderHeight(node.offsetHeight)
    update()
    headerObserver.current = new ResizeObserver(update)
    headerObserver.current.observe(node)
  }, [])
  useEffect(() => () => headerObserver.current?.disconnect(), [])
  const start = Math.min(visibleStart, Math.max(0, list.length - MESSAGE_PAGE))
  const hasEarlier = start > 0
  const inCall = !!(controller.voice?.sid && controller.voice.c === controller.dest)
  const listen = c.type === 'stage' && !m.admin && !role(m, m.self)?.speak
  const header = controller.thread ? (
    <ChatRibbon channelName={c.name} />
  ) : call ? (
    <ChatJoin
      icon={cIcon(c.type)}
      name={c.name}
      action={
        inCall
          ? { act: 'hangup', label: 'Disconnect', icon: 'PhoneOff', id: '', className: 'danger' }
          : {
              act: 'voice',
              label: listen ? 'Listen' : 'Join voice',
              icon: 'Headphones',
              id: c.id,
              className: 'primary',
            }
      }
    />
  ) : null

  const rows: ChatRow[] = []
  let last = ''
  for (const p of list.slice(start)) {
    const today = day(p.timestamp)
    const date = last !== today ? (today === day(Date.now()) ? 'Today' : today) : undefined
    last = today
    rows.push({ key: 'post:' + p.id, kind: 'post', post: p, date })
  }
  if (!list.length)
    rows.push({ key: 'empty', kind: 'empty', icon: cIcon(c.type), name: c.name, topic: c.topic })

  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const keyAt = useCallback((index: number) => rowsRef.current[index]?.key ?? String(index), [])
  const virtualizer = useVirtualizer<HTMLElement, HTMLDivElement>({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => estimateRow(rowsRef.current[index]),
    getItemKey: keyAt,
    overscan: 6,
    paddingStart: headerHeight,
    anchorTo: 'end',
    followOnAppend: true,
    scrollEndThreshold: 80,
  })

  const loadEarlier = useCallback(() => {
    setVisibleStart((value) => Math.max(0, value - MESSAGE_PAGE))
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const read = () => {
      const end = el.scrollHeight - el.scrollTop - el.clientHeight <= END_THRESHOLD
      setAtEnd((prev) => (prev === end ? prev : end))
      if (end) setUnread((n) => (n === 0 ? n : 0))
    }
    read()
    el.addEventListener('scroll', read, { passive: true })
    return () => el.removeEventListener('scroll', read)
  }, [scrollRef, viewKey])

  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => {
      const el = scrollRef.current
      if (!el) return
      const end = el.scrollHeight - el.scrollTop - el.clientHeight <= END_THRESHOLD
      setAtEnd(end)
      if (end) setUnread(0)
    })
    return () => cancelAnimationFrame(id)
  })

  const lastId = list[list.length - 1]?.id || ''
  const listLength = list.length
  const prevListRef = useRef({ view: viewKey, length: listLength, lastId })
  useEffect(() => {
    const prev = prevListRef.current
    prevListRef.current = { view: viewKey, length: listLength, lastId }
    if (prev.view !== viewKey || atEnd) return
    if (listLength > prev.length && prev.length > 0 && list[prev.length - 1]?.id === prev.lastId) {
      setUnread((n) => n + (listLength - prev.length))
    }
  }, [viewKey, list, listLength, lastId, atEnd])

  const jumpToLatest = useCallback(() => {
    const reduce =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    virtualizer.scrollToEnd({ behavior: reduce ? 'auto' : 'smooth' })
  }, [virtualizer])

  useLayoutEffect(() => {
    virtualizer.scrollToEnd()
  }, [virtualizer, headerHeight])

  useLayoutEffect(() => {
    if (hasEarlier) {
      const el = scrollRef.current
      if (el && virtualizer.getTotalSize() <= el.clientHeight) loadEarlier()
    }
  }, [hasEarlier, loadEarlier, rows.length, scrollRef, virtualizer])

  useEffect(() => {
    if (!hasEarlier) return
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      if (el.scrollTop < LOAD_EARLIER_DISTANCE) loadEarlier()
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [hasEarlier, loadEarlier, scrollRef])

  useLayoutEffect(() => {
    if (controller.jump) {
      const jumpId = controller.jump
      const listIndex = list.findIndex((p: any) => p.id === jumpId)
      if (listIndex < 0) {
        controller.jump = ''
        return
      }
      if (listIndex < start) {
        setVisibleStart(listIndex)
        return
      }
      const rowIndex = rows.findIndex((row) => row.kind === 'post' && row.post.id === jumpId)
      if (rowIndex < 0) return
      controller.jump = ''
      controller.scroll = false
      setFlashId(jumpId)
      virtualizer.scrollToIndex(rowIndex, { align: 'center' })
      return
    }
    if (controller.scroll) {
      controller.scroll = false
      virtualizer.scrollToEnd()
    }
  })

  const renderRow = (row: ChatRow): ReactNode => {
    if (row.kind === 'empty') return <ChatEmpty icon={row.icon} name={row.name} topic={row.topic} />
    return (
      <>
        {row.date ? <ChatDate>{row.date}</ChatDate> : null}
        <ChatBubble {...bubbleProps(controller, row.post)} flash={row.post.id === flashId} />
      </>
    )
  }

  return (
    <>
      <div style={{ position: 'relative', width: '100%', height: virtualizer.getTotalSize() }}>
        {header ? (
          <div ref={headerRef} style={{ position: 'absolute', top: 0, left: 0, width: '100%' }}>
            {header}
          </div>
        ) : null}
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const row = rows[virtualRow.index]
          if (!row) return null
          return (
            <div
              key={virtualRow.key}
              ref={virtualizer.measureElement}
              data-index={virtualRow.index}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${virtualRow.start}px)`,
                display: 'flow-root',
              }}
            >
              {renderRow(row)}
            </div>
          )
        })}
      </div>
      <JumpToLatest visible={!atEnd} unread={unread} onJump={jumpToLatest} />
    </>
  )
}

export function ChatRegion({
  controller,
  scrollRef,
}: {
  controller: FreecordController
  scrollRef: RefObject<HTMLElement | null>
}) {
  if (controller.screen || !controller.m) return controller.screen ? <Screen /> : null
  return <ChatList controller={controller} scrollRef={scrollRef} />
}

export function ContextRegion({ controller }: { controller: FreecordController }) {
  const m = controller.m
  if (!m || controller.home) return null
  const c = controller.current()
  const outdated = controller.compat().blockSend
  const locked = !controller.isDM() && !canPost(m.space, c, m.self, m.owner)
  const file = controller.file
  if (outdated)
    return (
      <ContextBar
        icon="TriangleAlert"
        text="Update required to keep sending messages"
        tone="danger"
      />
    )
  if (locked)
    return (
      <ContextBar
        icon="Lock"
        text="Posting restricted in this channel"
        tone="muted"
      />
    )
  if (controller.reply)
    return (
      <ContextBar
        icon="Reply"
        text={'Replying to ' + nick(m, controller.recordOf(controller.reply)?.key)}
        cancel
        cancelLabel="Cancel reply"
      />
    )
  if (controller.edit)
    return <ContextBar icon="Pencil" text="Editing message" cancel cancelLabel="Cancel edit" />
  if (file)
    return (
      <AttachmentCard
        name={file.name}
        sizeLabel={formatFileSize(file.size)}
        previewUrl={file.previewUrl}
        progress={controller.sendBusy ? (controller.sendProgress ?? 0) : null}
        cancelLabel="Remove attachment"
      />
    )
  if (controller.record)
    return (
      <ContextBar
        icon="Mic"
        text="Recording a voice note…"
        cancel
        cancelLabel="Cancel recording"
      />
    )
  return null
}

export function ResultsRegion({ controller }: { controller: FreecordController }) {
  const m = controller.m
  if (!m || !controller.drawer) return null
  const drawer = controller.drawer
  const q = controller.search.toLowerCase().trim().split(/\s+/)
  const items = controller
    .posts()
    .filter((p: any) =>
      drawer === 'pins'
        ? m.space.pins.includes(p.id)
        : drawer === 'saved'
          ? controller.local.saved.includes(p.id)
          : drawer === 'events'
            ? p.event
            : drawer === 'inbox'
              ? p.dm || p.text.includes('@' + nick(m, m.self))
              : q.every((t: string) =>
                  t.startsWith('in:')
                    ? m.space.channels.find((c: any) => c.id === p.channel)?.name.toLowerCase() === t.slice(3)
                    : t.startsWith('from:')
                      ? nick(m, p.key).toLowerCase().includes(t.slice(5))
                      : t === 'has:file'
                        ? p.file || p.art || p.media
                        : p.text.toLowerCase().includes(t),
                ),
    )
    .sort((x: any, y: any) =>
      drawer === 'events' ? x.event - y.event : Date.parse(y.timestamp) - Date.parse(x.timestamp),
    )
    .map((p: any) => ({
      id: p.id,
      author: nick(m, p.key),
      meta: p.event ? new Date(p.event).toLocaleString() : day(p.timestamp),
      text: p.text.slice(0, 160) || p.file?.name || p.mediaName || (p.media ? 'Attachment' : ''),
    }))
  return (
    <Results
      action={
        drawer === 'events'
          ? { act: 'event', label: 'Schedule an event', icon: 'Calendar', id: '', className: 'wide' }
          : undefined
      }
      items={items}
    />
  )
}
