import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ChatBubble,
  ChatDate,
  ChatEmpty,
  ChatJoin,
  ChatRibbon,
  ContextBar,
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
import { avatarIndex, cIcon, day, hue, nick, rich, role, time } from '../../view.ts'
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

export function ChatRegion({ controller }: { controller: FreecordController }) {
  if (controller.screen || !controller.m) return controller.screen ? <Screen /> : null
  const m = controller.m
  const c = controller.current()
  const call = ['voice', 'stage'].includes(c.type)
  const list = controller.posts().filter(
    (p: any) =>
      !p.join &&
      p.channel === controller.dest &&
      (controller.thread ? p.id === controller.thread || p.root === controller.thread : !p.root),
  )
  const nodes: ReactNode[] = []
  let last = ''
  for (const p of list) {
    const today = day(p.timestamp)
    if (last !== today) {
      nodes.push(<ChatDate key={`d${today}-${p.id}`}>{today === day(Date.now()) ? 'Today' : today}</ChatDate>)
      last = today
    }
    nodes.push(<ChatBubble key={p.id} {...bubbleProps(controller, p)} />)
  }
  const inCall = !!(controller.voice?.sid && controller.voice.c === controller.dest)
  const listen = c.type === 'stage' && !m.admin && !role(m, m.self)?.speak
  return (
    <>
      {controller.thread ? (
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
      ) : null}
      {list.length ? nodes : <ChatEmpty icon={cIcon(c.type)} name={c.name} topic={c.topic} />}
    </>
  )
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
      <ContextBar
        icon="FileText"
        text={file.name}
        meta={formatFileSize(file.size)}
        cancel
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
