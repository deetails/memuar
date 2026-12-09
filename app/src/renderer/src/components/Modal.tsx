import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Dialog } from '@animate-ui/react/primitives/base-ui/dialog'
import { MotionPopup } from './MotionPopup'
import { motion, useReducedMotion } from '../motion'
import { useDialogFocus } from '../useDialogFocus'
import { isDismissal } from '../dismissal'

export const ModalClose = Dialog.Close

/** Shared accessible dialog with restrained motion and safe initial focus. */
export function Modal({ title, description, children, onCancel, onDismiss, busy = false, closing=false, role = 'dialog', testId, container }: {
  title: string; description?: string; children: ReactNode
  /** called when the dialog is closed: by the close button, or by dismissing it */
  onCancel: () => void
  /** called when the dialog is only dismissed (a click away, Escape, blur): the question stays, it is shown again later */
  onDismiss?: () => void
  busy?: boolean; closing?:boolean; role?: 'dialog' | 'alertdialog'; testId?: string
  container?: HTMLElement | null
}) {
  const [open, setOpen] = useState(true)
  const reduce = useReducedMotion()
  useEffect(()=>{if(closing)setOpen(false)},[closing])
  const { popup, popupRef } = useDialogFocus()
  const cancel = useRef(onCancel)
  cancel.current = onCancel
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss
  const reason = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (open) return
    // Keep conditionally mounted callers alive until the primitive's exit finishes.
    const timer = setTimeout(() => {
      // a click away, Escape or a lost focus is not an answer: the question stays
      if (isDismissal(reason.current)) dismiss.current?.()
      else cancel.current()
    }, reduce ? motion.micro : motion.base)
    return () => clearTimeout(timer)
  }, [open, reduce])
  return <Dialog.Root open={open} onOpenChange={(next, event) => {
    if (!next && busy) { event.cancel(); return }
    if (!next) reason.current = event.reason
    setOpen(next)
  }}>
    <Dialog.Portal keepMounted container={container}>
      <Dialog.Backdrop className="app-modal-backdrop no-drag" transition={{ ease: motion.out, duration: (reduce ? motion.micro : motion.surface) / 1000 }} exitTransition={{ ease: motion.out, duration: (reduce ? motion.micro : motion.base) / 1000 }} />
      <MotionPopup ref={popupRef} data-testid={testId} role={role} aria-modal="true" aria-busy={busy || undefined}
        className="app-modal no-drag" finalFocus={false} initialFocus={() => {
          const first = popup.current?.querySelector<HTMLElement>('[data-dialog-focus], [data-dialog-cancel]')
          if (first instanceof HTMLInputElement) first.select()
          return first ?? popup.current
        }}>
        <div className="modal-copy">
          <Dialog.Title>{title}</Dialog.Title>
          {description && <Dialog.Description>{description}</Dialog.Description>}
        </div>
        {children}
      </MotionPopup>
    </Dialog.Portal>
  </Dialog.Root>
}
