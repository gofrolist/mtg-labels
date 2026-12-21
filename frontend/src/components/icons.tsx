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
