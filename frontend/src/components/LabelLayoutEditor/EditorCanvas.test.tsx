import { describe, expect, it, vi } from 'vitest'
import { useReducer } from 'react'
import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { EditorCanvas } from './EditorCanvas'
import { editorReducer, initEditorState } from './editorState'
import { sampleLabel } from './samples'
import { FIELD_MIME } from './FieldPalette'
import { iconBlock, layoutOf, textBlock } from './testLayouts'
import type { LabelLayout } from '../../types/labelLayout'

// jsdom can't lay anything out: the drag libraries are covered by the browser check.
let moveableProps: { onClickGroup: (e: unknown) => void }
vi.mock('react-moveable', () => ({
  default: (props: typeof moveableProps) => {
    moveableProps = props
    return null
  },
}))
vi.mock('react-selecto', () => ({ default: () => null }))

const sample = sampleLabel(
  { id: 's', item: { name: 'Bloomburrow', code: 'blb', released_at: '2024-08-02' } },
  'set'
)
const layout = layoutOf([
  textBlock({ id: 'name', text: '{name}', x: 0, y: 0, w: 0.6, h: 0.4 }),
  textBlock({ id: 'letter', text: '{letter}', x: 0.6, y: 0, w: 0.3, h: 0.4 }),
  iconBlock({ id: 'icon', source: 'set_symbol' }),
])

function Harness({
  initial = layout,
  showHidden = false,
  onDropField = vi.fn(),
}: {
  initial?: LabelLayout
  showHidden?: boolean
  onDropField?: () => void
}) {
  const [state, dispatch] = useReducer(editorReducer, initial, initEditorState)
  return (
    <>
      <EditorCanvas
        layout={state.draft}
        selection={state.selection}
        dispatch={dispatch}
        width={189}
        height={72}
        sample={sample}
        zoom={1}
        showHidden={showHidden}
        onDropField={onDropField}
      />
      <output data-testid="selection">{state.selection.join(',')}</output>
    </>
  )
}

const selection = () => screen.getByTestId('selection').textContent
const frame = (name: RegExp) => screen.getByRole('button', { name })

describe('EditorCanvas', () => {
  it('draws the sample label and a frame per printed block', () => {
    render(<Harness />)
    expect(screen.getByText('Bloomburrow')).toBeInTheDocument()
    expect(frame(/Text block: \{name\}/)).toBeInTheDocument()
    // No letter on a set label, and no icon without one: both are hidden.
    expect(screen.queryByRole('button', { name: /\{letter\}/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Icon block/ })).not.toBeInTheDocument()
  })

  it('shows hidden blocks faded when asked', () => {
    render(<Harness showHidden />)
    expect(frame(/Text block: \{letter\} \(hidden for this sample\)/)).toBeInTheDocument()
    expect(frame(/Icon block: Set symbol \(hidden for this sample\)/)).toBeInTheDocument()
  })

  it('positions frames in percentages of the label', () => {
    render(<Harness />)
    expect(frame(/\{name\}/)).toHaveStyle({ left: '0%', top: '0%', width: '60%', height: '40%' })
  })

  it('selects on press, toggles with Shift, and clears on the empty label', () => {
    render(<Harness showHidden />)
    fireEvent.pointerDown(frame(/\{name\}/))
    expect(selection()).toBe('name')
    fireEvent.pointerDown(frame(/\{letter\}/), { shiftKey: true })
    expect(selection()).toBe('name,letter')
    // Pressing a selected block keeps the group, so it can be dragged together.
    fireEvent.pointerDown(frame(/\{name\}/))
    expect(selection()).toBe('name,letter')
    fireEvent.pointerDown(frame(/\{letter\}/), { shiftKey: true })
    expect(selection()).toBe('name')
    fireEvent.pointerDown(screen.getByTestId('label-surface'))
    expect(selection()).toBe('')
  })

  describe('clicks inside a multi-selection box', () => {
    // Moveable reports the element under the pointer once its drag area steps aside.
    const click = (inputTarget: Element, shiftKey = false) =>
      act(() => moveableProps.onClickGroup({ inputTarget, inputEvent: { shiftKey } }))

    function selectBoth() {
      render(<Harness showHidden />)
      fireEvent.pointerDown(frame(/\{name\}/))
      fireEvent.pointerDown(frame(/\{letter\}/), { shiftKey: true })
      expect(selection()).toBe('name,letter')
    }

    it('Shift-click on a member removes it from the selection', () => {
      selectBoth()
      click(frame(/\{letter\}/), true)
      expect(selection()).toBe('name')
    })

    it('a plain click on a member selects only that block', () => {
      selectBoth()
      click(frame(/\{name\}/))
      expect(selection()).toBe('name')
    })

    it('a plain click on empty label space clears the selection', () => {
      selectBoth()
      click(screen.getByTestId('label-surface'))
      expect(selection()).toBe('')
    })
  })

  it('selects from the keyboard', () => {
    render(<Harness />)
    fireEvent.keyDown(frame(/\{name\}/), { key: 'Enter' })
    expect(selection()).toBe('name')
    expect(frame(/\{name\}/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('turns a dropped palette field into a block at the drop point', () => {
    const onDropField = vi.fn()
    render(<Harness onDropField={onDropField} />)
    const surface = screen.getByTestId('label-surface')
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect
    const area = screen.getByTestId('canvas-area')
    const dataTransfer = { types: [FIELD_MIME], getData: () => 'code', dropEffect: '' }
    fireEvent.dragOver(area, { dataTransfer })
    // jsdom has no DragEvent, so a drop is a plain Event: give it the pointer position.
    const drop = createEvent.drop(area, { dataTransfer })
    Object.defineProperties(drop, { clientX: { value: 50 }, clientY: { value: 25 } })
    fireEvent(area, drop)
    expect(onDropField).toHaveBeenCalledWith('code', { x: 0.25, y: 0.25 })
  })

  it('ignores drops that are not palette fields', () => {
    const onDropField = vi.fn()
    render(<Harness onDropField={onDropField} />)
    const dataTransfer = { types: ['Files'], getData: () => 'evil', dropEffect: '' }
    fireEvent.drop(screen.getByTestId('canvas-area'), { dataTransfer })
    expect(onDropField).not.toHaveBeenCalled()
  })
})
