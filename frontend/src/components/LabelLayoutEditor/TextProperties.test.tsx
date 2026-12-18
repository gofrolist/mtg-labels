import { describe, expect, it } from 'vitest'
import { useReducer } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TextProperties } from './TextProperties'
import { editorReducer, initEditorState } from './editorState'
import { layoutOf, textBlock } from './testLayouts'
import type { TextBlock } from '../../types/labelLayout'

function Harness({ initial }: { initial: TextBlock }) {
  const [state, dispatch] = useReducer(editorReducer, layoutOf([initial]), initEditorState)
  const block = state.draft.blocks[0] as TextBlock
  return (
    <>
      <TextProperties block={block} dispatch={dispatch} insertRef={{ current: null }} />
      <output data-testid="block">{JSON.stringify(block)}</output>
    </>
  )
}

const current = () => JSON.parse(screen.getByTestId('block').textContent!) as TextBlock

describe('TextProperties', () => {
  it('edits the template', () => {
    render(<Harness initial={textBlock()} />)
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: '{code}!' } })
    expect(current().text).toBe('{code}!')
  })

  it('changes font, overflow and case', async () => {
    render(<Harness initial={textBlock()} />)
    await userEvent.selectOptions(screen.getByLabelText('Font'), 'CinzelBold')
    await userEvent.selectOptions(screen.getByLabelText('When too long'), 'wrap')
    await userEvent.click(screen.getByLabelText('UPPERCASE'))
    expect(current()).toMatchObject({ font: 'CinzelBold', overflow: 'wrap', uppercase: true })
  })

  it('shows line height only for wrap', async () => {
    render(<Harness initial={textBlock()} />)
    expect(screen.queryByLabelText('Line height')).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('When too long'), 'wrap')
    expect(screen.getByLabelText('Line height')).toHaveValue(1.2)
  })

  it('lowers the minimum size with the size', () => {
    render(<Harness initial={textBlock({ size: 10, minSize: 8 })} />)
    fireEvent.change(screen.getByLabelText('Size (pt)'), { target: { value: '6' } })
    expect(current()).toMatchObject({ size: 6, minSize: 6 })
  })

  it('keeps the minimum size while a larger size is typed digit by digit', async () => {
    render(<Harness initial={textBlock({ size: 10, minSize: 6 })} />)
    const input = screen.getByLabelText('Size (pt)')
    await userEvent.clear(input)
    await userEvent.type(input, '40')
    await userEvent.tab()
    expect(current()).toMatchObject({ size: 40, minSize: 6 })
  })

  it('adds, reorders and removes fallbacks', async () => {
    render(<Harness initial={textBlock({ text: '{name}' })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add fallback' }))
    fireEvent.change(screen.getByLabelText('Fallback 1'), { target: { value: '{short_name}' } })
    await userEvent.click(screen.getByRole('button', { name: 'Add fallback' }))
    fireEvent.change(screen.getByLabelText('Fallback 2'), { target: { value: '{code}' } })
    expect(current().fallbacks).toEqual(['{short_name}', '{code}'])
    await userEvent.click(screen.getByRole('button', { name: 'Move fallback 2 up' }))
    expect(current().fallbacks).toEqual(['{code}', '{short_name}'])
    await userEvent.click(screen.getByRole('button', { name: 'Remove fallback 1' }))
    expect(current().fallbacks).toEqual(['{short_name}'])
    expect(
      within(screen.getByRole('group', { name: /Shorter versions/ })).getByLabelText('Fallback 1')
    ).toHaveValue('{short_name}')
  })

  it('allows at most five fallbacks', () => {
    render(<Harness initial={textBlock({ fallbacks: ['a', 'b', 'c', 'd', 'e'] })} />)
    expect(screen.getByRole('button', { name: 'Add fallback' })).toBeDisabled()
  })
})
