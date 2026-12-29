import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ButtonHTMLAttributes } from 'react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { Icon } from '../shared/Icon.tsx'
import { ControllerContext } from '../shared/controller-context.tsx'
import { Modal } from '../features/modal/Modal.tsx'
import { RailRegion, SideRegion, TopRegion, PeopleRegion } from './regions/shell.tsx'
import { ChatRegion, ContextRegion, DraftInput, ResultsRegion } from './regions/chat.tsx'
import { VoiceRegion } from './regions/voice.tsx'
import { HomeMain, HomeSide, HomeTop } from '../features/home/index.ts'
import { DiscoverSide, DiscoverTop, DiscoverMain } from '../features/discover/index.ts'
import { ActionProvider, useAct } from '@freecord/ui/freecord/primitives'
import { compatBanner } from '../compat.ts'
import { FreecordController, type AppRoute } from './controller.ts'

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

function ActButton({
  act,
  loading = false,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { act: string; loading?: boolean }) {
  const bind = useAct()
  const action = bind(act)
  const busy = loading || !!action['data-loading']
  return (
    <button
      type="button"
      {...action}
      {...rest}
      {...(busy ? { 'data-loading': true, 'aria-busy': true } : {})}
    />
  )
}

function parseRoute(pathname: string): AppRoute {
  if (pathname === '/discover' || pathname === '/discover/') return { home: false, peer: '', discover: true }
  const match = pathname.match(/^\/dm(?:\/([^/]+))?\/?$/)
  if (!match) return { home: false, peer: '', discover: false }
  let peer = match[1] || ''
  try {
    peer = decodeURIComponent(peer)
  } catch {}
  return { home: true, peer, discover: false }
}

export function FreecordApp() {
  const pathname = useLocation().pathname
  const navigate = useNavigate()
  const route = parseRoute(pathname)
  const [controller] = useState(() => new FreecordController())
  controller.navigateTo = (target) => {
    if (target.discover) navigate({ to: '/discover' })
    else if (!target.home) navigate({ to: '/' })
    else if (target.peer) navigate({ to: '/dm/$peer', params: { peer: target.peer } })
    else navigate({ to: '/dm' })
  }
  useSyncExternalStore(
    controller.subscribe,
    () => controller.version,
    () => controller.version,
  )
  const chatRef = useRef<HTMLElement>(null)
  const chatScroll = useRef<{ top: number; height: number; client: number } | null>(null)

  useEffect(() => {
    controller.applyRoute(route)
  }, [controller, route.home, route.peer, route.discover])

  useEffect(() => {
    controller.init().catch((e) => controller.error(e))
    return () => {
      controller.unmounted = true
    }
  }, [controller])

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
  }, [controller, controller.screen, controller.version])

  const c = controller
  const layoutClass = [
    'flex-1 min-h-0',
    c.splash ? 'splash' : '',
    c.showSide ? 'show-side' : '',
    c.showPeople ? 'show-people' : '',
    c.home || c.discover || c.hidePeople ? 'hide-people' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const runAction = (op: string, id = '', el: HTMLElement | null = null) =>
    c.handle(op, id, el).catch((err: unknown) => c.error(err))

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
          {c.discover ? <DiscoverSide /> : c.home ? <HomeSide /> : <SideRegion controller={c} />}
        </aside>
        <main>
          <header id="top">
            {c.discover ? <DiscoverTop /> : c.home ? <HomeTop /> : <TopRegion controller={c} />}
          </header>
          <div id="call">
            <VoiceRegion controller={c} />
          </div>
          <div id="flow">
            <section
              id="chat"
              aria-label="Conversation"
              ref={chatRef}
              className={c.home || c.discover ? 'overflow-hidden p-0' : ''}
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
              {c.discover ? <DiscoverMain /> : c.home ? <HomeMain /> : <ChatRegion controller={c} />}
            </section>
            {c.drawer ? (
              <aside id="panel">
                <header>
                  <h3>{c.panelTitle}</h3>
                  <ActButton act="close-drawer" className="ic" title="Close panel" aria-label="Close panel">
                    <Icon name="X" />
                  </ActButton>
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
          {c.home || c.discover ? null : (
          <div id="composer">
            <div id="context">
              <ContextRegion controller={c} />
            </div>
            <div id="write">
              <ActButton
                act="add"
                aria-label="Add attachment or poll"
                title="Add attachment or poll"
                disabled={c.draftDisabled}
              >
                <Icon name="CirclePlus" size={22} />
              </ActButton>
              <DraftInput controller={c} />
              <ActButton act="emoji" aria-label="Emoji" title="Emoji" disabled={c.draftDisabled}>
                <Icon name="Smile" size={19} />
              </ActButton>
              <ActButton
                act="record"
                aria-label="Voice message"
                title="Voice message"
                disabled={c.draftDisabled}
              >
                <Icon name={c.record ? 'CircleStop' : 'Mic'} size={19} />
              </ActButton>
              <ActButton
                act="send"
                loading={c.sendBusy}
                aria-label="Send"
                title="Send"
                disabled={c.draftDisabled || c.sendBusy}
              >
                <Icon name="Send" size={18} />
              </ActButton>
            </div>
          </div>
          )}
        </main>
        <aside id="people">
          {c.home || c.discover ? null : <PeopleRegion controller={c} />}
        </aside>
        </div>
      </div>
      <ActButton id="scrim" act="close-side" aria-label="Close navigation" />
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
