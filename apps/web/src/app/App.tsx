import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { Icon } from '../shared/Icon.tsx'
import { ControllerContext } from '../shared/controller-context.tsx'
import { Modal } from '../features/modal/Modal.tsx'
import { RailRegion, SideRegion, TopRegion, PeopleRegion } from './regions/shell.tsx'
import { ChatRegion, ContextRegion, ResultsRegion } from './regions/chat.tsx'
import { VoiceRegion } from './regions/voice.tsx'
import { HomeMain, HomeSide, HomeTop } from '../features/home/index.ts'
import { ActionProvider } from '@freecord/ui/freecord/primitives'
import { compatBanner } from '../compat.ts'
import { FreecordController } from './controller.ts'

declare const __FREECORD_VERSION__: string

function UpgradeBanner({ controller }: { controller: FreecordController }) {
  const banner = compatBanner(controller.compatStatus, controller.compatDismissed)
  if (!banner.visible) return null
  const required = banner.status === 'upgrade-required'
  return (
    <div
      role={banner.role}
      className={
        'flex items-center gap-10 border-b px-16 py-10 text-md ' +
        (required ? 'bg-tint text-red border-red' : 'bg-surface text-text border-border')
      }
    >
      <Icon name={required ? 'TriangleAlert' : 'Info'} size={16} />
      <span className="flex-1">{banner.message}</span>
      {banner.dismissible && (
        <button type="button" className="ic" title="Dismiss" aria-label="Dismiss" onClick={() => controller.dismissUpgrade()}>
          <Icon name="X" size={15} />
        </button>
      )}
    </div>
  )
}

function parseRoute(pathname: string): { home: boolean; peer: string } {
  const match = pathname.match(/^\/dm(?:\/([^/]+))?\/?$/)
  if (!match) return { home: false, peer: '' }
  let peer = match[1] || ''
  try {
    peer = decodeURIComponent(peer)
  } catch {}
  return { home: true, peer }
}

export function FreecordApp() {
  const pathname = useLocation().pathname
  const navigate = useNavigate()
  const route = parseRoute(pathname)
  const [controller] = useState(() => new FreecordController())
  controller.navigateTo = (target) => {
    if (!target.home) navigate({ to: '/' })
    else if (target.peer) navigate({ to: '/dm/$peer', params: { peer: target.peer } })
    else navigate({ to: '/dm' })
  }
  useSyncExternalStore(
    controller.subscribe,
    () => controller.version,
    () => controller.version,
  )
  const draftRef = useRef<HTMLTextAreaElement>(null)
  const chatRef = useRef<HTMLElement>(null)
  const chatScroll = useRef<{ top: number; height: number; client: number } | null>(null)

  useEffect(() => {
    controller.applyRoute(route)
  }, [controller, route.home, route.peer])

  useEffect(() => {
    controller.init().catch((e) => controller.error(e))
    return () => {
      controller.unmounted = true
    }
  }, [controller])

  useLayoutEffect(() => {
    controller.draftEl = draftRef.current
    if (draftRef.current) {
      draftRef.current.style.height = 'auto'
      draftRef.current.style.height = Math.min(145, draftRef.current.scrollHeight) + 'px'
    }
  })

  useEffect(() => {
    document.title = controller.pageTitle
  }, [controller.pageTitle, controller])

  useLayoutEffect(() => {
    const el = chatRef.current
    if (!el) return
    const prev = chatScroll.current
    if (prev) {
      const wasBottom = prev.height - prev.client - prev.top < 70
      if (controller.scroll || wasBottom) el.scrollTop = el.scrollHeight
      else el.scrollTop = prev.top
    } else el.scrollTop = el.scrollHeight
    controller.scroll = false
    chatScroll.current = {
      top: el.scrollTop,
      height: el.scrollHeight,
      client: el.clientHeight,
    }
  }, [controller.screen, controller])

  const c = controller
  const layoutClass = [
    'flex-1 min-h-0',
    c.splash ? 'splash' : '',
    c.showSide ? 'show-side' : '',
    c.showPeople ? 'show-people' : '',
    c.home || c.hidePeople ? 'hide-people' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const runAction = (op: string, id = '', el: HTMLElement | null = null) => {
    c.handle(op, id, el).catch((err: unknown) => c.error(err))
  }

  return (
    <ControllerContext.Provider value={c}>
    <ActionProvider value={runAction}>
      <div className="flex h-dvh flex-col">
        <UpgradeBanner controller={c} />
        <div
          id="layout"
          className={layoutClass}
          onClick={(e) => {
            // Only rich() HTML (channel mentions, spoilers) has no React handler of its own.
            const el = (e.target as Element | null)?.closest('[data-act]') as HTMLElement | null
            if (!el || el.hasAttribute('data-react') || (el as HTMLButtonElement).disabled) return
            e.preventDefault()
            runAction(el.dataset.act ?? '', el.dataset.id, el)
          }}
        >
        <nav aria-label="Communities" id="rail">
          <RailRegion controller={c} />
        </nav>
        <aside id="side">
          {c.home ? <HomeSide /> : <SideRegion controller={c} />}
        </aside>
        <main>
          <header id="top">
            {c.home ? <HomeTop /> : <TopRegion controller={c} />}
          </header>
          <div id="call">
            <VoiceRegion controller={c} />
          </div>
          <div id="flow">
            <section
              id="chat"
              aria-label="Conversation"
              ref={chatRef}
              className={c.home ? 'overflow-hidden p-0' : ''}
              onScroll={() => {
                const el = chatRef.current
                if (el)
                  chatScroll.current = {
                    top: el.scrollTop,
                    height: el.scrollHeight,
                    client: el.clientHeight,
                  }
              }}
            >
              {c.home ? <HomeMain /> : <ChatRegion controller={c} />}
            </section>
            {c.drawer ? (
              <aside id="panel">
                <header>
                  <h3>{c.panelTitle}</h3>
                  <button
                    type="button"
                    className="ic"
                    title="Close panel"
                    aria-label="Close panel"
                    data-act="close-drawer"
                    data-react
                    onClick={() => runAction('close-drawer')}
                  >
                    <Icon name="X" />
                  </button>
                </header>
                {c.drawer === 'search' && (
                  <input
                    aria-label="Search messages"
                    placeholder="Text, from:name, in:channel, has:file"
                    value={c.search}
                    onChange={(e) => c.setSearch(e.target.value)}
                  />
                )}
                <div className="results">
                  <ResultsRegion controller={c} />
                </div>
              </aside>
            ) : null}
          </div>
          {c.home ? null : (
          <div id="composer">
            <div id="context">
              <ContextRegion controller={c} />
            </div>
            <div id="write">
              <button
                type="button"
                data-act="add"
                data-react
                aria-label="Add attachment or poll"
                title="Add attachment or poll"
                disabled={c.draftDisabled}
                onClick={() => runAction('add')}
              >
                <Icon name="CirclePlus" size={22} />
              </button>
              <textarea
                id="draft"
                ref={draftRef}
                rows={1}
                maxLength={10000}
                placeholder={c.draftPlaceholder}
                aria-label="Message"
                value={c.draftValue}
                disabled={c.draftDisabled}
                onChange={(e) => c.draftInput(e.target.value)}
                onKeyDown={(e) => c.draftKeyDown(e)}
                onPaste={(e) => c.draftPaste(e)}
              />
              <button
                type="button"
                data-act="emoji"
                data-react
                aria-label="Emoji"
                title="Emoji"
                disabled={c.draftDisabled}
                onClick={() => runAction('emoji')}
              >
                <Icon name="Smile" size={19} />
              </button>
              <button
                type="button"
                data-act="record"
                data-react
                aria-label="Voice message"
                title="Voice message"
                disabled={c.draftDisabled}
                onClick={() => runAction('record')}
              >
                <Icon name={c.record ? 'CircleStop' : 'Mic'} size={19} />
              </button>
              <button
                type="button"
                data-act="send"
                data-react
                aria-label="Send"
                title="Send"
                disabled={c.draftDisabled || c.sendBusy}
                onClick={() => runAction('send')}
              >
                <Icon name={c.sendBusy ? 'Clock' : 'Send'} size={18} />
              </button>
            </div>
          </div>
          )}
        </main>
        <aside id="people">
          {c.home ? null : <PeopleRegion controller={c} />}
        </aside>
        </div>
      </div>
      <button
        type="button"
        id="scrim"
        data-act="close-side"
        data-react
        aria-label="Close navigation"
        onClick={() => runAction('close-side')}
      />
      <input
        type="file"
        hidden
        id="upload"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) c.uploadFile(f).catch((err) => c.error(err))
          e.target.value = ''
        }}
      />
      <Modal />
      <div
        title={`Build ${__FREECORD_VERSION__}`}
        style={{
          position: 'fixed',
          right: 6,
          bottom: 4,
          zIndex: 60,
          font: '10px ui-monospace, monospace',
          color: 'var(--sub)',
          opacity: 0.55,
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      >
        {__FREECORD_VERSION__}
      </div>
      <div
        id="notice"
        role="status"
        className={`${c.noticeState.bad ? 'bad ' : ''}${c.noticeState.show ? 'show' : ''}`}
      >
        {c.noticeState.msg}
      </div>
    </ActionProvider>
    </ControllerContext.Provider>
  )
}
