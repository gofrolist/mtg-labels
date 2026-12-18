import type { ReactNode } from 'react'

interface CheckRowProps {
  /** The checkbox element's DOM id, which its label points at. */
  inputId: string
  name: string
  /** The label's tooltip; the name by default, as a long one is cut off. */
  title?: string
  /** Drawn before the name, inside the label. */
  icon?: ReactNode
  checked: boolean
  onChange: () => void
  /** Drawn after the label. */
  children?: ReactNode
}

/** A checkbox and its label in a list. */
export function CheckRow({
  inputId,
  name,
  title = name,
  icon,
  checked,
  onChange,
  children,
}: CheckRowProps) {
  return (
    <div className="flex items-center hover:bg-mtg-hover-bg rounded px-1 py-0.5 transition-colors">
      <input
        type="checkbox"
        id={inputId}
        checked={checked}
        onChange={onChange}
        className="checkbox mr-2"
      />
      <label
        className="flex items-center cursor-pointer flex-1 min-w-0"
        htmlFor={inputId}
        title={title}
      >
        {icon}
        <span className="truncate text-base">{name}</span>
      </label>
      {children}
    </div>
  )
}
