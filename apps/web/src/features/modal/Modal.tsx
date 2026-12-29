import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent } from 'react'
import { Dialog, DialogContent } from '@freecord/ui/components/arc/dialog/dialog'
import { useController } from '../../shared/controller-context.tsx'

const ModalFormContext = createContext<(disabled: boolean) => void>(() => {})

/** Lets a dialog body disable its submit button while its form is incomplete. */
export function useModalSubmitDisabled(disabled: boolean): void {
  const setDisabled = useContext(ModalFormContext)
  useEffect(() => {
    setDisabled(disabled)
    return () => setDisabled(false)
  }, [disabled, setDisabled])
}

export function Modal() {
  const controller = useController()
  const modal = controller.modal
  const formRef = useRef<HTMLFormElement>(null)
  const lastModal = useRef(modal)
  if (modal) lastModal.current = modal
  const shown = modal ?? lastModal.current
  const shownId = shown?.id
  const [formDisabled, setFormDisabled] = useState<{ id?: number; disabled: boolean }>({
    id: shownId,
    disabled: false,
  })
  const setForm = useCallback(
    (disabled: boolean) => setFormDisabled({ id: shownId, disabled }),
    [shownId],
  )
  const submitDisabled = formDisabled.id === shownId && formDisabled.disabled

  useEffect(() => {
    if (!modal || !controller.selectModalText) return
    controller.selectModalText = false
    requestAnimationFrame(() => formRef.current?.querySelector('textarea')?.select())
  }, [modal?.id, controller])

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    controller.submitModal(Object.fromEntries(new FormData(e.currentTarget)))
  }

  const contentClass = [shown?.wide ? 'w-[min(calc(100vw_-_32px),1100px)]!' : '', shown?.dialogClass || '']
    .filter(Boolean)
    .join(' ')

  return (
    <Dialog
      open={!!modal}
      onOpenChange={(open) => {
        if (!open && controller.modal) controller.closeModal()
      }}
    >
      {shown ? (
        <DialogContent
          title={shown.title}
          {...(shown.description ? { description: shown.description } : {})}
          {...(contentClass ? { className: contentClass } : {})}
        >
          <ModalFormContext.Provider value={setForm}>
            <form key={shown.id} ref={formRef} onSubmit={onSubmit} className="form p-0">
              {shown.body}
              {shown.progress && (
                <div className="progress" role="status">
                  {shown.progress.done == null ? (
                    <progress />
                  ) : (
                    <progress max={shown.progress.total} value={shown.progress.done} />
                  )}
                  <span>{shown.progress.text}</span>
                </div>
              )}
              {shown.error ? (
                <p className="form-error text-red border border-red rounded-2xl px-12 py-10 text-md" role="alert">
                  {shown.error}
                </p>
              ) : null}
              {shown.callback && (
                <footer className={shown.splitFooter ? 'grid grid-cols-2 gap-10' : 'flex justify-end gap-10'}>
                  <button
                    type="button"
                    data-act="close"
                    data-react
                    className={shown.splitFooter ? 'w-full' : undefined}
                    onClick={() => controller.closeModal()}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={shown.splitFooter ? 'primary w-full' : 'primary'}
                    disabled={shown.busy || submitDisabled}
                    data-loading={shown.busy || undefined}
                    aria-busy={shown.busy || undefined}
                  >
                    {shown.submitText || shown.submit}
                  </button>
                </footer>
              )}
            </form>
          </ModalFormContext.Provider>
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
