import { useEffect, useRef, type FormEvent } from 'react'
import { Dialog, DialogContent } from '@freecord/ui/components/arc/dialog/dialog'
import { useController } from '../../shared/controller-context.tsx'

export function Modal() {
  const controller = useController()
  const modal = controller.modal
  const formRef = useRef<HTMLFormElement>(null)
  const lastModal = useRef(modal)
  if (modal) lastModal.current = modal
  const shown = modal ?? lastModal.current

  useEffect(() => {
    if (!modal || !controller.selectModalText) return
    controller.selectModalText = false
    requestAnimationFrame(() => formRef.current?.querySelector('textarea')?.select())
  }, [modal?.id, controller])

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    controller.submitModal(Object.fromEntries(new FormData(e.currentTarget)))
  }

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
          {...(shown.wide ? { className: 'w-[min(calc(100vw_-_32px),1100px)]!' } : {})}
        >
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
              <footer className="flex justify-end gap-10">
                <button type="button" data-act="close" data-react onClick={() => controller.closeModal()}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="primary"
                  disabled={shown.busy}
                  data-loading={shown.busy || undefined}
                  aria-busy={shown.busy || undefined}
                >
                  {shown.submitText || shown.submit}
                </button>
              </footer>
            )}
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
