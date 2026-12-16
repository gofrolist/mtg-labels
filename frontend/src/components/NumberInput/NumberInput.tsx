import { useState, type InputHTMLAttributes } from 'react'

type NativeProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'
>

interface NumberInputProps extends NativeProps {
  value: number
  /** Called with each valid, in-range number the user types, and on blur. */
  onValueChange: (value: number) => void
  min?: number
  max?: number
  integer?: boolean
}

/**
 * A number field the user can clear and retype.
 *
 * A plain controlled `<input type="number" value={n}>` that ignores
 * unparsable input snaps back: backspacing "5" to "" leaves the state at 5,
 * so React writes "5" straight back. This keeps what the user typed as a
 * local draft, passes on only valid in-range numbers while typing, and on
 * blur clamps an out-of-range number or restores the last value if the
 * field was left empty.
 */
export function NumberInput({
  value,
  onValueChange,
  min,
  max,
  integer = false,
  onBlur,
  ...rest
}: NumberInputProps) {
  const [draft, setDraft] = useState(() => String(value))
  const [lastValue, setLastValue] = useState(value)

  const parse = (raw: string) => (integer ? parseInt(raw, 10) : parseFloat(raw))
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))

  // Follow changes made elsewhere (reset, preset, template switch) without
  // clobbering a draft that already means this value, like "1." or "01".
  if (value !== lastValue) {
    setLastValue(value)
    if (parse(draft) !== value) setDraft(String(value))
  }

  return (
    <input
      {...rest}
      type="number"
      inputMode={integer ? 'numeric' : 'decimal'}
      min={min}
      max={max}
      value={draft}
      onChange={e => {
        const raw = e.target.value
        setDraft(raw)
        const n = parse(raw)
        if (!Number.isNaN(n) && n === clamp(n) && n !== value) onValueChange(n)
      }}
      onBlur={e => {
        const n = parse(draft)
        if (Number.isNaN(n)) {
          setDraft(String(value))
        } else {
          const committed = clamp(n)
          if (committed !== value) onValueChange(committed)
          setDraft(String(committed))
        }
        onBlur?.(e)
      }}
    />
  )
}
