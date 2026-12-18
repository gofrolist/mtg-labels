import { useRef, type ReactNode, type Ref, type RefObject } from 'react'
import { XIcon } from '../icons'

interface ModalFrameProps {
  /** From `useModalDialog`: the focus trap looks for controls inside this element. */
  dialogRef: RefObject<HTMLDivElement | null>
  onClose: () => void
  /** Id of the element that names the dialog. */
  labelledBy: string
  /** Extra classes for the backdrop, e.g. a darker tint. */
  backdropClassName?: string
  panelClassName: string
  children: ReactNode
}

/**
 * Backdrop and panel shared by the app's modals (wire it up with `useModalDialog`).
 *
 * A click on the backdrop closes the modal only if the press started there too:
 * a drag that starts inside the panel (selecting text in a field) and is released
 * over the backdrop must not close it and throw away what was typed.
 */
export function ModalFrame({
  dialogRef,
  onClose,
  labelledBy,
  backdropClassName = 'bg-black/50',
  panelClassName,
  children,
}: ModalFrameProps) {
  const pressStartedOnBackdrop = useRef(false)

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className={`fixed inset-0 z-[100] flex items-center justify-center overscroll-contain ${backdropClassName}`}
      onMouseDown={e => {
        pressStartedOnBackdrop.current = e.target === e.currentTarget
      }}
      onClick={e => {
        if (e.target === e.currentTarget && pressStartedOnBackdrop.current) onClose()
      }}
    >
      <div className={panelClassName}>{children}</div>
    </div>
  )
}

/** The × button in a modal's header. */
export function CloseIconButton({
  onClick,
  buttonRef,
}: {
  onClick: () => void
  buttonRef?: Ref<HTMLButtonElement>
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      className="flex h-9 w-9 items-center justify-center text-mtg-text-muted hover:text-mtg-text"
      aria-label="Close"
    >
      <XIcon />
    </button>
  )
}

/** Panel of the app's small dialogs (feedback, donate). */
export const MODAL_PANEL_CLASS =
  'mx-4 w-full max-w-[500px] rounded-lg bg-mtg-card-bg border border-mtg-border shadow-xl p-4'
