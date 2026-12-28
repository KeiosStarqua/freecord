import { useEffect, useRef, type FormEvent } from 'react'
import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'

export function Modal() {
  const controller = useController()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const modal = controller.modal

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (modal && !dialog.open) dialog.showModal()
    if (!modal && dialog.open) dialog.close()
    if (modal && controller.selectModalText) {
      controller.selectModalText = false
      requestAnimationFrame(() => dialog.querySelector('textarea')?.select())
    }
  }, [modal?.id, !!modal, controller])

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    controller.submitModal(Object.fromEntries(new FormData(e.currentTarget)))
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
            <button
              type="button"
              className="ic"
              title="Close"
              aria-label="Close"
              data-act="close"
              data-react
              onClick={() => controller.closeModal()}
            >
              <Icon name="X" />
            </button>
          </header>
          <div className="form">
            {modal.body}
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
              <p className="form-error text-red border border-red rounded-2xl px-12 py-10 text-md" role="alert">
                {modal.error}
              </p>
            ) : null}
          </div>
          {modal.callback && (
            <footer>
              <button type="button" data-act="close" data-react onClick={() => controller.closeModal()}>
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
