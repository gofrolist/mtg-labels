import type { ReactNode } from 'react'

interface CheckRowProps {
  /** The checkbox element's DOM id, which its label points at. */
  inputId: string
  name: string
  /** The label's tooltip; the name by default, as a long one is cut off. */
  title?: string
  /** Drawn before the name, inside the label. */
  icon?: ReactNode
  /** Drawn after the name, inside the label. */
  mark?: ReactNode
  /** Drawn in place of the label, while its text is being edited. */
  editor?: ReactNode
  checked: boolean
  onChange: () => void
  /** Tints the row while it is ticked. */
  highlighted?: boolean
  /** Drawn after the label. */
  children?: ReactNode
}

/** A checkbox and its label in a list. */
export function CheckRow({
  inputId,
  name,
  title = name,
  icon,
  mark,
  editor,
  checked,
  onChange,
  highlighted = false,
  children,
}: CheckRowProps) {
  return (
    <div className={`check-row ${highlighted && checked ? 'check-row-selected' : ''}`}>
      <input
        type="checkbox"
        id={inputId}
        checked={checked}
        onChange={onChange}
        // The label names it otherwise.
        aria-label={editor ? name : undefined}
        className="checkbox mr-2.5"
      />
      {editor ?? (
        <label
          className="flex items-center cursor-pointer flex-1 min-w-0"
          htmlFor={inputId}
          title={title}
        >
          {icon}
          <span className="truncate text-base">{name}</span>
          {mark}
        </label>
      )}
      {children}
    </div>
  )
}
