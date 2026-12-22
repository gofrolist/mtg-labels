import type { ReactNode } from 'react'

interface StrokeIconProps {
  /** Width and height in px. */
  size?: number
  className?: string
  children: ReactNode
}

/** A decorative 24×24 line icon (Lucide style) drawn in the current text colour. */
export function StrokeIcon({ size = 16, className, children }: StrokeIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

type IconProps = Omit<StrokeIconProps, 'children'>

/** ×, for close and clear buttons. */
export function XIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </StrokeIcon>
  )
}

/** ›, rotated a quarter turn when the thing it toggles is open. */
export function ChevronIcon({ open, className = '', ...props }: IconProps & { open: boolean }) {
  return (
    <StrokeIcon
      {...props}
      className={`${className} transition-transform duration-200 ease-out ${open ? 'rotate-90' : ''}`}
    >
      <path d="m9 18 6-6-6-6" />
    </StrokeIcon>
  )
}

/** For buttons that edit text in place. */
export function PencilIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z" />
      <path d="m15 5 4 4" />
    </StrokeIcon>
  )
}

/** An arrow turning back, for returning to a default. */
export function ResetIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </StrokeIcon>
  )
}

/** A name tag, for what the user named. */
export function TagIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z" />
      <path d="M7.5 7.5h.01" />
    </StrokeIcon>
  )
}
