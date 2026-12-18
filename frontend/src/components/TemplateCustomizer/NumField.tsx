import { useId } from 'react'
import { NumberInput } from '../NumberInput/NumberInput'

interface NumFieldProps {
  label: string
  value: number
  onChange: (v: number) => void
  min?: number
  step?: number
  integer?: boolean
}

/** A text field or select, without a width (add one: `w-full` would win over `w-auto`). */
export const fieldClasses =
  'h-9 px-2.5 py-1.5 border border-mtg-border rounded-lg bg-mtg-input-bg text-mtg-text text-sm focus:outline-none focus:ring-2 focus:ring-mtg-accent'
export const inputClasses = `w-full ${fieldClasses}`

export function NumField({ label, value, onChange, min = 0, step = 0.01, integer }: NumFieldProps) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs text-mtg-text-muted">
        {label}
      </label>
      <NumberInput
        id={id}
        integer={integer}
        value={value}
        min={min}
        step={step}
        onValueChange={onChange}
        className={inputClasses}
      />
    </div>
  )
}
