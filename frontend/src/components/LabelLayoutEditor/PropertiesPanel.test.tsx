import { describe, expect, it } from 'vitest'
import { useReducer } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PropertiesPanel } from './PropertiesPanel'
import { editorReducer, initEditorState } from './editorState'
import { iconBlock, layoutOf, textBlock } from './testLayouts'
import type { LabelLayout } from '../../types/labelLayout'

// Drawn on Avery 5160 (189 × 72 pt), the label the panel shows.
const layout = layoutOf(
  [
    textBlock({ id: 'a', x: 18.9, y: 7.2, w: 37.8, h: 14.4 }),
    textBlock({ id: 'b', x: 94.5, y: 28.8, w: 56.7, h: 28.8 }),
    iconBlock({ id: 'c', x: 132.3, y: 7.2, w: 37.8, h: 14.4 }),
    textBlock({ id: 'e', x: 132.3, y: 64.8, w: 56.7, h: 7.2 }),
  ],
  { width: 189, height: 72 }
)

function Harness({ selection, unit = 'in' }: { selection: string[]; unit?: 'in' | 'mm' }) {
  const [state, dispatch] = useReducer(editorReducer, layout, l =>
    editorReducer(initEditorState(l), { type: 'select', ids: selection })
  )
  return (
    <>
      <PropertiesPanel
        layout={state.draft}
        selection={state.selection}
        dispatch={dispatch}
        unit={unit}
        labelWidth={189}
        labelHeight={72}
        insertRef={{ current: null }}
      />
      <output data-testid="state">{JSON.stringify(state.draft)}</output>
      <output data-testid="history">{state.past.length}</output>
      <output data-testid="selection">{state.selection.join(',')}</output>
    </>
  )
}

const history = () => Number(screen.getByTestId('history').textContent)
const draft = () => JSON.parse(screen.getByTestId('state').textContent!) as LabelLayout
const find = (id: string) => draft().blocks.find(b => b.id === id)!

describe('PropertiesPanel', () => {
  it('edits the layout gap when nothing is selected', () => {
    render(<Harness selection={[]} />)
    fireEvent.change(screen.getByLabelText('Gap around blocks (pt)'), { target: { value: '3' } })
    expect(draft().gap).toBe(3)
  })

  it('aligns a block inside its box', async () => {
    render(<Harness selection={['a']} />)
    const align = screen.getByRole('group', { name: 'Align' })
    await userEvent.click(within(align).getByRole('button', { name: 'Center' }))
    const valign = screen.getByRole('group', { name: 'Vertical align' })
    await userEvent.click(within(valign).getByRole('button', { name: 'Bottom' }))
    expect(find('a')).toMatchObject({ align: 'center', valign: 'bottom' })
  })

  it('steps the frame fields by a thousandth of an inch or a hundredth of a millimetre', () => {
    const { unmount } = render(<Harness selection={['a']} />)
    expect(screen.getByLabelText('X (in)')).toHaveAttribute('step', '0.001')
    unmount()
    render(<Harness selection={['a']} unit="mm" />)
    expect(screen.getByLabelText('X (mm)')).toHaveAttribute('step', '0.01')
  })

  it('shows and edits the position in the template unit', () => {
    render(<Harness selection={['a']} />)
    // 18.9 pt = 0.2625 in
    expect(screen.getByLabelText('X (in)')).toHaveValue(0.263)
    fireEvent.change(screen.getByLabelText('X (in)'), { target: { value: '0.5' } })
    expect(find('a').x).toBeCloseTo(36, 4)
  })

  it('pins a block for labels of another size', async () => {
    render(<Harness selection={['a']} />)
    const across = screen.getByRole('group', { name: 'Pin horizontally' })
    const down = screen.getByRole('group', { name: 'Pin vertically' })
    expect(within(across).getByRole('button', { name: 'Left' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await userEvent.click(within(across).getByRole('button', { name: 'Stretch' }))
    await userEvent.click(within(down).getByRole('button', { name: 'Bottom' }))
    expect(find('a')).toMatchObject({ pinX: 'stretch', pinY: 'bottom' })
  })

  it('edits show-when conditions', async () => {
    render(<Harness selection={['a']} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add condition' }))
    await userEvent.selectOptions(screen.getByLabelText('Condition 1 field'), 'letter')
    await userEvent.selectOptions(screen.getByLabelText('Condition 1 test'), 'false')
    expect(find('a').showWhen).toEqual([{ field: 'letter', present: false }])
    await userEvent.click(screen.getByRole('button', { name: 'Remove condition 1' }))
    expect(find('a').showWhen).toEqual([])
  })

  it('locks, reorders, duplicates and deletes a block', async () => {
    render(<Harness selection={['a']} />)
    await userEvent.click(screen.getByLabelText('Lock position'))
    expect(find('a').locked).toBe(true)
    expect(screen.getByRole('button', { name: 'Send backward' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Bring forward' }))
    expect(draft().blocks.map(b => b.id)).toEqual(['b', 'a', 'c', 'e'])
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    expect(draft().blocks).toHaveLength(5)
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(draft().blocks).toHaveLength(4)
  })

  it('changes an icon block source', async () => {
    render(<Harness selection={['c']} />)
    await userEvent.selectOptions(screen.getByLabelText('Icon'), 'mana_symbol')
    expect(find('c')).toMatchObject({ type: 'icon', source: 'mana_symbol' })
  })

  it('aligns and distributes several blocks', async () => {
    render(<Harness selection={['a', 'b']} />)
    expect(screen.getByText('2 blocks selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Distribute horizontally' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Align left edges' }))
    expect(find('b').x).toBe(18.9)
  })

  it('keeps what is typed into a size field instead of clamping each keystroke', () => {
    render(<Harness selection={['a']} />)
    const w = screen.getByLabelText('W (in)')
    for (const typed of ['0', '0.0', '0.5']) {
      fireEvent.change(w, { target: { value: typed } })
      expect((w as HTMLInputElement).value).toBe(typed)
    }
    expect(find('a').w).toBeCloseTo(36, 4)
  })

  it('refuses an out-of-range position while typing and clamps on blur', () => {
    render(<Harness selection={['b']} />)
    const x = screen.getByLabelText('X (in)') as HTMLInputElement
    const before = find('b').x
    fireEvent.change(x, { target: { value: '2' } })
    expect(x.value).toBe('2')
    expect(find('b').x).toBe(before)
    fireEvent.blur(x)
    // 189 - 56.7 pt = 132.3 pt = 1.8375 in, rounded down to 1.837
    expect(x.value).toBe('1.837')
    expect(find('b').x).toBeLessThanOrEqual(132.3)
    expect(find('b').x).toBeGreaterThan(132.2)
  })

  it('disables the position and size fields of a locked block', async () => {
    render(<Harness selection={['a']} />)
    for (const label of ['X (in)', 'Y (in)', 'W (in)', 'H (in)'])
      expect(screen.getByLabelText(label)).toBeEnabled()
    await userEvent.click(screen.getByLabelText('Lock position'))
    for (const label of ['X (in)', 'Y (in)', 'W (in)', 'H (in)'])
      expect(screen.getByLabelText(label)).toBeDisabled()
  })

  it('leaves a block flush to the edge alone on focus and blur', () => {
    render(<Harness selection={['e']} />)
    const w = screen.getByLabelText('W (in)') as HTMLInputElement
    expect(w.value).toBe('0.788')
    fireEvent.focus(w)
    fireEvent.blur(w)
    expect(w.value).toBe('0.788')
    expect(find('e')).toMatchObject({ x: 132.3, w: 56.7 })
    expect(history()).toBe(0)
  })

  it('re-enables the fields when the lock is cleared', async () => {
    render(<Harness selection={['a']} />)
    await userEvent.click(screen.getByLabelText('Lock position'))
    await userEvent.click(screen.getByLabelText('Lock position'))
    expect(screen.getByLabelText('X (in)')).toBeEnabled()
  })
})
