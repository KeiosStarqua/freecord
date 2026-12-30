import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ButtonHTMLAttributes } from 'react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { isFreenetShell, onShellMessage } from 'freenet-shell-bridge'
import { parseShellHash, setShellRoute } from '@freecord/transport/shell-hash'
import { Icon } from '../shared/Icon.tsx'
import { ControllerContext } from '../shared/controller-context.tsx'
import { Modal } from '../features/modal/Modal.tsx'
import { RailRegion, SideRegion, TopRegion, PeopleRegion } from './regions/shell.tsx'
import { ChatRegion, ContextRegion, DraftInput, ResultsRegion } from './regions/chat.tsx'
import { DebugRegion } from './regions/debug.tsx'
import { VoiceRegion } from './regions/voice.tsx'
import { HomeMain, HomeSide, HomeTop } from '../features/home/index.ts'
import { DiscoverSide, DiscoverTop, DiscoverMain } from '../features/discover/index.ts'
import { SettingsSide, SettingsTop, SettingsMain, parseSettingsSection } from '../features/settings/index.ts'
import { AboutSide, AboutTop, AboutMain } from '../features/about/index.ts'
import { ActionProvider, useAct } from '@freecord/ui/freecord/primitives'
import { ComposerAddMenu } from '@freecord/ui/freecord/composer-menu'
import { ChatComposer } from '@freecord/ui/freecord/chat'
import { compatBanner } from '../compat.ts'
import { FreecordController, type AppRoute } from './controller.ts'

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
  if (pathname === '/discover' || pathname === '/discover/')
    return { home: false, peer: '', discover: true, settings: false, settingsSection: '', about: false }
  const settingsMatch = pathname.match(/^\/settings(?:\/([^/]+))?\/?$/)
  if (settingsMatch)
    return {
      home: false,
      peer: '',
      discover: false,
      settings: true,
      settingsSection: parseSettingsSection(settingsMatch[1]) || 'general',
      about: false,
    }
  if (pathname === '/about' || pathname === '/about/')
    return { home: false, peer: '', discover: false, settings: false, settingsSection: '', about: true }
  const match = pathname.match(/^\/dm(?:\/([^/]+))?\/?$/)
  if (!match)
    return { home: false, peer: '', discover: false, settings: false, settingsSection: '', about: false }
  let peer = match[1] || ''
  try {
    peer = decodeURIComponent(peer)
  } catch {}
  return { home: true, peer, discover: false, settings: false, settingsSection: '', about: false }
}

function routePath(route: AppRoute): string {
  if (route.about) return '/about'
  if (route.settings) return '/settings/' + (parseSettingsSection(route.settingsSection) || 'general')
  if (route.discover) return '/discover'
  if (!route.home) return '/'
  return route.peer ? '/dm/' + encodeURIComponent(route.peer) : '/dm'
}

export function FreecordApp() {
  const pathname = useLocation().pathname
  const navigate = useNavigate()
  const route = parseRoute(pathname)
  const [controller] = useState(() => new FreecordController())
  const go = (target: AppRoute, replace = false) => {
    if (target.about) navigate({ to: '/about', replace })
    else if (target.settings)
      navigate({
        to: '/settings/$section',
        params: { section: parseSettingsSection(target.settingsSection) || 'general' },
        replace,
      })
    else if (target.discover) navigate({ to: '/discover', replace })
    else if (!target.home) navigate({ to: '/', replace })
    else if (target.peer) navigate({ to: '/dm/$peer', params: { peer: target.peer }, replace })
    else navigate({ to: '/dm', replace })
  }
  controller.navigateTo = (target) => go(target)
  useSyncExternalStore(
    controller.subscribe,
    () => controller.version,
    () => controller.version,
  )
  const chatRef = useRef<HTMLElement>(null)
  const shellBooted = useRef(false)
  const pendingShellRoute = useRef('')

  useEffect(() => {
    if (!isFreenetShell()) return
    const fromHash = parseShellHash(window.location.hash).route
    if (fromHash && fromHash !== pathname) {
      pendingShellRoute.current = fromHash
      go(parseRoute(fromHash), true)
      return
    }
    shellBooted.current = true
    setShellRoute(routePath(route))
  }, [])

  useEffect(() => {
    if (!isFreenetShell()) return
    const path = routePath(route)
    if (!shellBooted.current) {
      if (!pendingShellRoute.current || path !== pendingShellRoute.current) return
      shellBooted.current = true
    }
    setShellRoute(path)
  }, [route.home, route.peer, route.discover, route.settings, route.settingsSection, route.about])

  useEffect(() => {
    if (!route.settings) return
    const expected = routePath(route)
    if (pathname === expected || pathname === expected + '/') return
    navigate({ to: '/settings/$section', params: { section: route.settingsSection }, replace: true })
  }, [pathname, route.home, route.peer, route.discover, route.settings, route.settingsSection])

  useEffect(() => {
    if (!isFreenetShell()) return
    return onShellMessage((msg) => {
      if (msg.type !== 'hash') return
      const parsed = parseShellHash(msg.hash)
      if (!parsed.vault && !parsed.route) return
      go(parseRoute(parsed.route || '/'), true)
    })
  }, [])

  useEffect(() => {
    controller.applyRoute(route)
  }, [controller, route.home, route.peer, route.discover, route.settings, route.settingsSection, route.about])

  useEffect(() => {
    controller.init().catch((e) => controller.error(e))
    return () => {
      controller.unmounted = true
    }
  }, [controller])

  useEffect(() => {
    document.title = controller.pageTitle
  }, [controller.pageTitle, controller])

  const c = controller
  const layoutClass = [
    'flex-1 min-h-0',
    c.splash ? 'splash' : '',
    c.showSide ? 'show-side' : '',
    c.showPeople ? 'show-people' : '',
    c.home || c.discover || c.settings || c.about || c.hidePeople ? 'hide-people' : '',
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
          {c.discover ? (
            <DiscoverSide />
          ) : c.settings ? (
            <SettingsSide />
          ) : c.about ? (
            <AboutSide />
          ) : c.home ? (
            <HomeSide />
          ) : (
            <SideRegion controller={c} />
          )}
        </aside>
        <main>
          <header id="top">
            {c.discover ? (
              <DiscoverTop />
            ) : c.settings ? (
              <SettingsTop />
            ) : c.about ? (
              <AboutTop />
            ) : c.home ? (
              <HomeTop />
            ) : (
              <TopRegion controller={c} />
            )}
          </header>
          <div id="call">
            <VoiceRegion controller={c} />
          </div>
          <div id="flow">
            <section
              id="chat"
              aria-label={c.about ? 'About Freecord' : c.settings ? 'Community settings' : 'Conversation'}
              ref={chatRef}
              className={c.home || c.discover || c.settings || c.about ? 'overflow-hidden p-0' : ''}
            >
              {c.discover ? (
                <DiscoverMain />
              ) : c.settings ? (
                c.m ? (
                  <SettingsMain />
                ) : (
                  <ChatRegion controller={c} scrollRef={chatRef} />
                )
              ) : c.about ? (
                <AboutMain />
              ) : c.home ? (
                <HomeMain />
              ) : (
                <ChatRegion controller={c} scrollRef={chatRef} />
              )}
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
            {c.debugOpen && c.pref.debug && !c.splash ? <DebugRegion controller={c} /> : null}
          </div>
          {c.home || c.discover || c.settings || c.about ? null : (
            <ChatComposer
              id="composer"
              writeId="write"
              context={
                <div id="context">
                  <ContextRegion controller={c} />
                </div>
              }
              leading={
                <ComposerAddMenu
                  label="Add to message"
                  disabled={c.draftDisabled}
                  items={[
                    { act: 'upload', icon: 'Upload', label: 'Upload a file', disabled: !!c.edit },
                    ...(!c.isDM()
                      ? [
                          {
                            act: 'poll',
                            icon: 'ChartNoAxesColumn',
                            label: 'Create poll',
                            disabled: !!c.edit || !!c.reply,
                          },
                          {
                            act: 'event',
                            icon: 'CalendarDays',
                            label: 'Schedule event',
                            disabled: !!c.edit || !!c.reply,
                          },
                        ]
                      : []),
                    { act: 'help', icon: 'Keyboard', label: 'Commands & formatting' },
                  ]}
                />
              }
              input={
                <div className="min-w-0 flex-1 max-mobile:text-xl">
                  <DraftInput controller={c} />
                </div>
              }
              trailing={[
                { act: 'emoji', icon: 'Smile', label: 'Emoji', size: 19, disabled: c.draftDisabled },
                {
                  act: 'record',
                  icon: c.record ? 'CircleStop' : 'Mic',
                  label: 'Voice message',
                  size: 19,
                  disabled: c.draftDisabled,
                },
              ]}
              send={{
                act: 'send',
                label: 'Send',
                disabled: c.draftDisabled || c.sendBusy,
                loading: c.sendBusy,
              }}
            />
          )}
        </main>
        <aside id="people">
          {c.home || c.discover || c.settings || c.about ? null : <PeopleRegion controller={c} />}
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
