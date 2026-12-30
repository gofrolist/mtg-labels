import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface NavButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  /** Give it `shrink-0 pointer-events-none`, like the label. */
  icon: ReactNode
  label: string
  /** Small accent text after the label, e.g. the active template's name. */
  badge?: ReactNode
  /** The button's name in the usage statistics. */
  'data-track': string
}

/** A button in the top bar (Template, Filters, Feedback). */
export function NavButton({ icon, label, badge, ...buttonProps }: NavButtonProps) {
  return (
    <button type="button" className="btn btn-nav select-none" {...buttonProps}>
      {icon}
      <span className="pointer-events-none">{label}</span>
      {badge && (
        <span className="text-mtg-accent text-xs shrink-0 max-w-32 truncate pointer-events-none">
          {badge}
        </span>
      )}
    </button>
  )
}
