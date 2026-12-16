import { useRef, type ReactNode, type Ref, type RefObject } from 'react'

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
      className="text-mtg-text-muted hover:text-mtg-text p-1"
      aria-label="Close"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </svg>
    </button>
  )
}

/** Panel of the app's small dialogs (feedback, donate). */
export const MODAL_PANEL_CLASS =
  'mx-4 w-full max-w-[500px] rounded-lg bg-mtg-card-bg border border-mtg-border shadow-xl p-4'
