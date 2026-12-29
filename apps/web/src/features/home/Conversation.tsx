import { useLayoutEffect, useRef } from 'react'
import { Icon } from '../../shared/Icon.tsx'
import { useAct } from '@freecord/ui/freecord/primitives'
import { useController } from '../../shared/controller-context.tsx'
import { Banner } from './FriendsHome.tsx'
import { MAX_DM_BYTES, bytesLength, conversationFor } from './model.ts'

const pad = (n: number) => String(n).padStart(2, '0')
function stamp(t: number): string {
  if (!t) return ''
  const d = new Date(t)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes())
  return sameDay ? hm : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + hm
}

export function Conversation() {
  const c = useController()
  const bind = useAct()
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
  const lastT = messages.at(-1)?.t || 0

  useLayoutEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [peer, lastId, lastT])

  const sendAct = bind('g-send')
  const submit = () => {
    if (disabled || !c.gDraft.trim()) return
    c.sendGlobal().catch((e: unknown) => c.error(e))
  }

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
        className="min-h-0 flex-1 overflow-y-auto px-20 py-14"
      >
        {messages.length ? (
          <div className="flex flex-col gap-8">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.dir === 'out' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[78%] rounded-4xl px-14 py-9 text-md ${
                    m.dir === 'out' ? 'bg-tint text-text' : 'bg-surface text-body'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words leading-content">{m.text}</p>
                  <time className="mt-4 block text-xs opacity-70">{stamp(m.t)}</time>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-8 text-center text-sub">
            <Icon name="MessageCircle" size={32} />
            <h3 className="text-xl font-semibold text-text">No messages yet</h3>
            <p className="max-w-[360px] text-md">
              {blocked ? 'You blocked this user.' : 'Send the first message to ' + name + '.'}
            </p>
          </div>
        )}
      </div>
      <div className="border-t border-border px-20 pb-14 pt-10">
        <p className="mb-7 text-xs text-sub">
          Direct messages are text only · attachments are not supported · {bytes} / {MAX_DM_BYTES} bytes
        </p>
        <div
          className={`flex items-end gap-8 rounded-4xl border border-border bg-field px-12 py-9 ${
            tooLong ? 'border-red' : 'focus-within:border-purple'
          }`}
        >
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
            className="max-h-[120px] min-h-24 min-w-0 flex-1 resize-none bg-transparent text-md text-text outline-none disabled:opacity-disabled"
          />
          <button
            type="button"
            {...sendAct}
            aria-label="Send"
            title="Send"
            disabled={disabled || !c.gDraft.trim()}
            data-loading={c.gSending || sendAct['data-loading'] || undefined}
            aria-busy={c.gSending || sendAct['aria-busy'] || undefined}
            className="flex h-36 w-36 flex-none items-center justify-center rounded-xl bg-purple text-white hover:bg-accent hover:text-bg disabled:opacity-disabled"
          >
            <Icon name="Send" size={18} />
          </button>
        </div>
        {tooLong ? (
          <p role="alert" className="mt-6 text-sm text-red">
            Message is {bytes - MAX_DM_BYTES} bytes over the limit.
          </p>
        ) : null}
      </div>
    </div>
  )
}
