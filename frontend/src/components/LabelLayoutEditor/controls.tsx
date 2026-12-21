import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { templateError } from '../../utils/layoutValidation'
import { NumberInput } from '../NumberInput/NumberInput'
import type { InsertTarget } from './FieldPalette'

interface TemplateInputProps {
  label: string
  value: string
  /** Called with each valid template typed or inserted. */
  onChange: (value: string) => void
  /** Set while this input has focus, so palette clicks insert at its caret. */
  insertRef: RefObject<InsertTarget>
}

/**
 * A template field: literal text with {field} tokens. What the user types stays in
 * the input; only valid templates reach the layout, and the error shows meanwhile.
 */
export function TemplateInput({ label, value, onChange, insertRef }: TemplateInputProps) {
  const id = useId()
  const errorId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(value)
  const [lastValue, setLastValue] = useState(value)
  // Follow changes made elsewhere (undo, another block's values) over the draft.
  if (value !== lastValue) {
    setLastValue(value)
    if (draft !== value) setDraft(value)
  }
  const error = templateError(draft)

  const update = (next: string) => {
    setDraft(next)
    // Not compared with `value`: `insert` is handed out at focus time, so its `value` can be
    // older than the layout's. The reducer ignores a change that alters nothing.
    if (templateError(next) === null) onChange(next)
  }

  const insert = (token: string) => {
    const input = inputRef.current
    if (!input) return
    // Read from the input: this function was handed out at focus time.
    const text = input.value
    const start = input.selectionStart ?? text.length
    const end = input.selectionEnd ?? start
    update(text.slice(0, start) + token + text.slice(end))
    const caret = start + token.length
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(caret, caret)
    })
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={draft}
        spellCheck={false}
        aria-invalid={error !== null}
        aria-describedby={error ? errorId : undefined}
        onChange={e => update(e.target.value)}
        onFocus={() => {
          insertRef.current = insert
        }}
        onBlur={() => {
          insertRef.current = null
        }}
        className="field w-full font-mono"
      />
      {error && (
        <p id={errorId} className="hint hint-danger">
          {error}
        </p>
      )}
    </div>
  )
}

interface NumberFieldProps {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 0.5,
  disabled,
}: NumberFieldProps) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <NumberInput
        id={id}
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={onChange}
        className="field w-full"
      />
    </div>
  )
}

interface SelectFieldProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  disabled?: boolean
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: SelectFieldProps<T>) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={e => onChange(e.target.value as T)}
        className="field w-full"
      >
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

interface CheckboxFieldProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export function CheckboxField({ label, checked, onChange }: CheckboxFieldProps) {
  return (
    <label className="flex items-center gap-2 text-sm text-mtg-text">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="checkbox"
      />
      {label}
    </label>
  )
}

interface ButtonGroupProps<T extends string> {
  label: string
  /** Name the group for screen readers only, to line it up with unlabelled controls. */
  hideLabel?: boolean
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}

export function ButtonGroup<T extends string>({
  label,
  hideLabel,
  value,
  options,
  onChange,
}: ButtonGroupProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1">
      {!hideLabel && <span className="field-label">{label}</span>}
      <div className="flex">
        {options.map((option, i) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={`btn flex-auto rounded-none active:scale-100 px-2 leading-4 focus-visible:z-10 xl:whitespace-nowrap ${
              i === 0 ? 'rounded-l' : '-ml-px'
            } ${i === options.length - 1 ? 'rounded-r' : ''} ${
              option.value === value ? 'btn-primary' : ''
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

interface IconButtonProps {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}

/** A small square button named by `label` (its content is a symbol). */
export function IconButton({ label, onClick, disabled, children }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="btn w-9 shrink-0 px-0"
    >
      {children}
    </button>
  )
}
