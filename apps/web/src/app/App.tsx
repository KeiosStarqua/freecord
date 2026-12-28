import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type RefObject } from 'react'
import { iconPath } from '../icons.ts'
import { compatBanner } from '../compat.ts'
import { FreecordController } from './controller.ts'

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: iconPath(name) }}
    />
  )
}

function Modal({ controller, dialogRef }: { controller: FreecordController; dialogRef: RefObject<HTMLDialogElement | null> }) {
  const modal = controller.modal
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (modal && !dialog.open) dialog.showModal()
    if (!modal && dialog.open) dialog.close()
    if (modal && controller.selectModalText) {
      controller.selectModalText = false
      requestAnimationFrame(() => {
        const field = dialog.querySelector('textarea')
        field?.select()
      })
    }
  }, [modal?.id, !!modal, controller, dialogRef])

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    controller.submitModal(fields)
  }

  return (
    <dialog
      id="modal"
      ref={dialogRef}
      onClose={() => {
        if (controller.modal) controller.closeModal()
      }}
    >
      {modal && (
        <form
          key={modal.id}
          onSubmit={onSubmit}
          onPaste={(e) => {
            const t = e.target
            if (!(t instanceof HTMLInputElement) || !t.hasAttribute('data-secret')) return
            // Password inputs strip newlines; keep pasted words separated.
            e.preventDefault()
            const text = e.clipboardData.getData('text').trim().split(/\s+/).join(' ')
            t.setRangeText(text, t.selectionStart ?? 0, t.selectionEnd ?? 0, 'end')
          }}
        >
          <header>
            <h2>{modal.title}</h2>
            <button type="button" className="ic" title="Close" aria-label="Close" data-act="close">
              <Icon name="X" />
            </button>
          </header>
          <div className="form">
            <div dangerouslySetInnerHTML={{ __html: modal.html }} />
            {modal.progress && (
              <div className="progress" role="status">
                {modal.progress.done == null ? (
                  <progress />
                ) : (
                  <progress max={modal.progress.total} value={modal.progress.done} />
                )}
                <span>{modal.progress.text}</span>
              </div>
            )}
            {modal.error ? (
              <p
                className="form-error text-red border border-red rounded-2xl px-12 py-10 text-md"
                role="alert"
              >
                {modal.error}
              </p>
            ) : null}
          </div>
          {modal.callback && (
            <footer>
              <button type="button" data-act="close" className="">
                Cancel
              </button>
              <button type="submit" className="primary" disabled={modal.busy}>
                {modal.submitText || modal.submit}
              </button>
            </footer>
          )}
        </form>
      )}
    </dialog>
  )
}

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

export function FreecordApp() {
  const [controller] = useState(() => new FreecordController())
  useSyncExternalStore(
    controller.subscribe,
    () => controller.version,
    () => controller.version,
  )
  const draftRef = useRef<HTMLTextAreaElement>(null)
  const chatRef = useRef<HTMLElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const chatScroll = useRef<{ top: number; height: number; client: number } | null>(null)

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
  }, [controller.chatHtml, controller])

  const c = controller
  const layoutClass = [
    'flex-1 min-h-0',
    c.splash ? 'splash' : '',
    c.showSide ? 'show-side' : '',
    c.showPeople ? 'show-people' : '',
    c.hidePeople ? 'hide-people' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <>
      <div className="flex h-dvh flex-col">
        <UpgradeBanner controller={c} />
        <div id="layout" className={layoutClass}>
        <nav aria-label="Communities" id="rail" dangerouslySetInnerHTML={{ __html: c.railHtml }} />
        <aside id="side" dangerouslySetInnerHTML={{ __html: c.sideHtml }} />
        <main>
          <header id="top" dangerouslySetInnerHTML={{ __html: c.topHtml }} />
          <div id="call" />
          <div id="flow">
            <section
              id="chat"
              aria-label="Conversation"
              ref={chatRef}
              onScroll={() => {
                const el = chatRef.current
                if (el)
                  chatScroll.current = {
                    top: el.scrollTop,
                    height: el.scrollHeight,
                    client: el.clientHeight,
                  }
              }}
              dangerouslySetInnerHTML={{ __html: c.chatHtml }}
            />
            {c.drawer ? (
              <aside id="panel">
                <header>
                  <h3>{c.panelTitle}</h3>
                  <button
                    className="ic"
                    title="Close panel"
                    aria-label="Close panel"
                    data-act="close-drawer"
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
                <div
                  className="results"
                  dangerouslySetInnerHTML={{ __html: c.resultsHtml }}
                />
              </aside>
            ) : null}
          </div>
          {c.friendsView ? null : (
          <div id="composer">
            <div id="context" dangerouslySetInnerHTML={{ __html: c.contextHtml }} />
            <div id="write">
              <button
                data-act="add"
                aria-label="Add attachment or poll"
                title="Add attachment or poll"
                disabled={c.draftDisabled}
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
                data-act="emoji"
                aria-label="Emoji"
                title="Emoji"
                disabled={c.draftDisabled}
              >
                <Icon name="Smile" size={19} />
              </button>
              <button
                data-act="record"
                aria-label="Voice message"
                title="Voice message"
                disabled={c.draftDisabled}
              >
                <Icon name={c.record ? 'CircleStop' : 'Mic'} size={19} />
              </button>
              <button
                data-act="send"
                aria-label="Send"
                title="Send"
                disabled={c.draftDisabled || c.sendBusy}
              >
                <Icon name={c.sendBusy ? 'Clock' : 'Send'} size={18} />
              </button>
            </div>
          </div>
          )}
        </main>
        <aside id="people" dangerouslySetInnerHTML={{ __html: c.peopleHtml }} />
        </div>
      </div>
      <button id="scrim" data-act="close-side" aria-label="Close navigation" />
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
      <Modal controller={c} dialogRef={dialogRef} />
      <div
        id="notice"
        role="status"
        className={`${c.noticeState.bad ? 'bad ' : ''}${c.noticeState.show ? 'show' : ''}`}
      >
        {c.noticeState.msg}
      </div>
    </>
  )
}
