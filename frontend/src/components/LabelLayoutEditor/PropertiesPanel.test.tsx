import { describe, expect, it } from 'vitest'
import { useReducer } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PropertiesPanel } from './PropertiesPanel'
import { editorReducer, initEditorState } from './editorState'
import { iconBlock, layoutOf, textBlock } from './testLayouts'
import type { LabelLayout } from '../../types/labelLayout'

const layout = layoutOf([
  textBlock({ id: 'a', x: 0.1, y: 0.1, w: 0.2, h: 0.2 }),
  textBlock({ id: 'b', x: 0.5, y: 0.4, w: 0.3, h: 0.4 }),
  iconBlock({ id: 'c', x: 0.7, y: 0.1, w: 0.2, h: 0.2 }),
])

function Harness({ selection }: { selection: string[] }) {
  const [state, dispatch] = useReducer(editorReducer, layout, l =>
    editorReducer(initEditorState(l), { type: 'select', ids: selection })
  )
  return (
    <>
      <PropertiesPanel
        layout={state.draft}
        selection={state.selection}
        dispatch={dispatch}
        unit="in"
        labelWidth={189}
        labelHeight={72}
        insertRef={{ current: null }}
      />
      <output data-testid="state">{JSON.stringify(state.draft)}</output>
      <output data-testid="selection">{state.selection.join(',')}</output>
    </>
  )
}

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
    await userEvent.click(screen.getByRole('button', { name: 'Center' }))
    await userEvent.click(screen.getByRole('button', { name: 'Bottom' }))
    expect(find('a')).toMatchObject({ align: 'center', valign: 'bottom' })
  })

  it('shows and edits the position in the template unit', () => {
    render(<Harness selection={['a']} />)
    // 0.1 × 189 pt = 18.9 pt = 0.2625 in
    expect(screen.getByLabelText('X (in)')).toHaveValue(0.263)
    fireEvent.change(screen.getByLabelText('X (in)'), { target: { value: '0.5' } })
    expect(find('a').x).toBeCloseTo(36 / 189, 4)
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
    expect(draft().blocks.map(b => b.id)).toEqual(['b', 'a', 'c'])
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    expect(draft().blocks).toHaveLength(4)
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(draft().blocks).toHaveLength(3)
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
    expect(find('b').x).toBe(0.1)
  })
})
