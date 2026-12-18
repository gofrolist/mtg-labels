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

export function NumField({ label, value, onChange, min = 0, step = 0.01, integer }: NumFieldProps) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <NumberInput
        id={id}
        integer={integer}
        value={value}
        min={min}
        step={step}
        onValueChange={onChange}
        className="field w-full"
      />
    </div>
  )
}
