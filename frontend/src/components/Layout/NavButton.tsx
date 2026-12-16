import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface NavButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  /** Give it `shrink-0 pointer-events-none`, like the label. */
  icon: ReactNode
  label: string
  /** Small accent tag after the label, e.g. the active template's name. */
  badge?: ReactNode
}

/** A button in the top bar (Template, Filters, Feedback). */
export function NavButton({ icon, label, badge, ...buttonProps }: NavButtonProps) {
  return (
    <button
      type="button"
      className="h-9 px-3 py-0 flex items-center gap-2 rounded-lg bg-white/10 border border-white/20 hover:bg-white/20 transition-colors text-sm text-white font-medium cursor-pointer select-none"
      {...buttonProps}
    >
      {icon}
      <span className="pointer-events-none">{label}</span>
      {badge && (
        <span className="bg-mtg-accent text-gray-900 text-xs px-2 py-0.5 rounded font-bold shrink-0 pointer-events-none">
          {badge}
        </span>
      )}
    </button>
  )
}
