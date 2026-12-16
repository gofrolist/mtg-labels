import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { NumberInput } from './NumberInput'

function Controlled({
  initial = 5,
  onValueChange = () => {},
  ...props
}: {
  initial?: number
  onValueChange?: (n: number) => void
  min?: number
  max?: number
  integer?: boolean
}) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <NumberInput
        aria-label="qty"
        value={value}
        onValueChange={n => {
          setValue(n)
          onValueChange(n)
        }}
        {...props}
      />
      <button onClick={() => setValue(42)}>external</button>
      <output data-testid="value">{value}</output>
    </>
  )
}

const input = () => screen.getByLabelText('qty') as HTMLInputElement
const committed = () => screen.getByTestId('value').textContent

describe('NumberInput', () => {
  it('can be cleared and retyped without snapping back', () => {
    render(<Controlled integer min={1} max={100} />)
    fireEvent.change(input(), { target: { value: '' } })
    expect(input().value).toBe('')
    expect(committed()).toBe('5')
    fireEvent.change(input(), { target: { value: '3' } })
    expect(input().value).toBe('3')
    expect(committed()).toBe('3')
  })

  it('restores the last value when left empty', () => {
    render(<Controlled integer min={1} max={100} />)
    fireEvent.change(input(), { target: { value: '' } })
    fireEvent.blur(input())
    expect(input().value).toBe('5')
    expect(committed()).toBe('5')
  })

  it('holds back out-of-range numbers while typing and clamps them on blur', () => {
    const onValueChange = vi.fn()
    render(<Controlled integer min={1} max={100} onValueChange={onValueChange} />)
    fireEvent.change(input(), { target: { value: '150' } })
    expect(onValueChange).not.toHaveBeenCalled()
    expect(input().value).toBe('150')
    fireEvent.blur(input())
    expect(onValueChange).toHaveBeenLastCalledWith(100)
    expect(input().value).toBe('100')
  })

  it('keeps a decimal draft that already means the value', () => {
    render(<Controlled initial={1} min={0} />)
    fireEvent.change(input(), { target: { value: '1.50' } })
    expect(committed()).toBe('1.5')
    // The committed 1.5 comes back as the prop; the typed "1.50" stays.
    expect(input().value).toBe('1.50')
  })

  it('follows a value changed from outside', () => {
    render(<Controlled integer min={1} max={100} />)
    fireEvent.click(screen.getByText('external'))
    expect(input().value).toBe('42')
  })
})
