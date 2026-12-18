import { describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ButtonGroup, TemplateInput } from './controls'
import type { InsertTarget } from './FieldPalette'

function renderTemplate(value = '{code}') {
  const onChange = vi.fn()
  const insertRef = createRef<InsertTarget>() as { current: InsertTarget }
  insertRef.current = null
  const view = render(
    <TemplateInput label="Text" value={value} onChange={onChange} insertRef={insertRef} />
  )
  return { onChange, insertRef, view, input: screen.getByLabelText('Text') as HTMLInputElement }
}

describe('TemplateInput', () => {
  it('passes on valid templates', () => {
    const { onChange, input } = renderTemplate()
    fireEvent.change(input, { target: { value: '{code} - {name}' } })
    expect(onChange).toHaveBeenCalledWith('{code} - {name}')
  })

  it('keeps an invalid template in the input with its error', () => {
    const { onChange, input } = renderTemplate()
    fireEvent.change(input, { target: { value: '{foo}' } })
    expect(onChange).not.toHaveBeenCalled()
    expect(input).toHaveValue('{foo}')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Unknown field {foo}')).toBeInTheDocument()
  })

  it('follows a new value from outside (undo)', () => {
    const { view, input } = renderTemplate()
    fireEvent.change(input, { target: { value: '{foo}' } })
    const insertRef = { current: null }
    view.rerender(
      <TemplateInput label="Text" value="{name}" onChange={vi.fn()} insertRef={insertRef} />
    )
    expect(input).toHaveValue('{name}')
  })

  it('passes on an insertion that restores the value the input had when focused', async () => {
    const onChange = vi.fn()
    const insertRef = { current: null as InsertTarget }
    const field = (value: string) => (
      <TemplateInput label="Text" value={value} onChange={onChange} insertRef={insertRef} />
    )
    const view = render(field('{name}'))
    const input = screen.getByLabelText('Text') as HTMLInputElement
    await userEvent.click(input)
    fireEvent.change(input, { target: { value: '{code}' } })
    view.rerender(field('{code}'))
    onChange.mockClear()
    input.setSelectionRange(0, input.value.length)
    act(() => insertRef.current!('{name}'))
    expect(onChange).toHaveBeenCalledWith('{name}')
  })

  it('offers a caret insertion while focused', async () => {
    const { onChange, insertRef, input } = renderTemplate('A  B')
    await userEvent.click(input)
    input.setSelectionRange(2, 2)
    expect(insertRef.current).not.toBeNull()
    act(() => insertRef.current!('{code}'))
    expect(onChange).toHaveBeenCalledWith('A {code} B')
    fireEvent.blur(input)
    expect(insertRef.current).toBeNull()
  })
})

describe('ButtonGroup', () => {
  it('marks the current option and reports a new one', async () => {
    const onChange = vi.fn()
    render(
      <ButtonGroup
        label="Align"
        value="left"
        options={[
          { value: 'left', label: 'Left' },
          { value: 'right', label: 'Right' },
        ]}
        onChange={onChange}
      />
    )
    expect(screen.getByRole('button', { name: 'Left' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Right' }))
    expect(onChange).toHaveBeenCalledWith('right')
  })
})
