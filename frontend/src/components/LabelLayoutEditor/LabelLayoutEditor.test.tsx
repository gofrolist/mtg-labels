import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LabelLayoutEditor } from './LabelLayoutEditor'
import { useLabelLayouts } from '../../hooks/useLabelLayouts'
import { layoutNameError } from '../../utils/layoutValidation'
import { labelGeometry } from '../../utils/templateUtils'
import { classicLayout } from '../../utils/layoutEngine/classic'
import type { LayoutSample } from '../../types/labelLayout'
import { printJob, type PrintInputs } from '../../utils/printJob'

// jsdom can't lay anything out: the drag libraries are covered by the browser check.
vi.mock('react-moveable', () => ({ default: () => null }))
vi.mock('react-selecto', () => ({ default: () => null }))
const generatePDF = vi.fn()
vi.mock('../../api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  generatePDF: (options: unknown) => generatePDF(options),
}))

const geometry = labelGeometry('avery5160', false, null)
const withId: LayoutSample = {
  id: 'set-1',
  item: { name: 'Bloomburrow', code: 'blb', released_at: '2024-08-02' },
}
const withoutId: LayoutSample = { item: { name: 'Duskmourn: House of Horror', code: 'dsk' } }

function setup(samples: LayoutSample[] = [withoutId], inputs?: PrintInputs) {
  const hook = renderHook(() => useLabelLayouts())
  const onClose = vi.fn()
  const editor = () => (
    <LabelLayoutEditor
      api={hook.result.current}
      geometry={geometry}
      samples={samples}
      printJob={inputs && printJob(inputs)}
      pdfTemplate={{ template: 'avery5160' }}
      unit="in"
      onClose={onClose}
    />
  )
  const view = render(editor())
  const rerender = () => view.rerender(editor())
  return { hook, onClose, rerender }
}

const dialog = () => screen.getByRole('dialog', { name: 'Label layout editor' })
const frames = () => screen.queryAllByRole('button', { name: /block:/ })
const palette = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Fields' })).getByRole('button', { name })

afterEach(() => generatePDF.mockReset())

/** Add blocks until the layout holds the most it can, with the last one selected. */
async function fillToLimit() {
  await userEvent.click(screen.getByLabelText('Show hidden blocks'))
  for (let i = frames().length; i < 40; i++) await userEvent.click(palette('Free text'))
  expect(frames()).toHaveLength(40)
}

describe('LabelLayoutEditor', () => {
  it('opens on Classic for the current template', () => {
    setup()
    expect(dialog()).toBeInTheDocument()
    expect(screen.getByLabelText('Layout')).toHaveValue('classic')
    expect(screen.getByText(/Classic is built in/)).toBeInTheDocument()
    expect(frames().length).toBeGreaterThan(0)
  })

  it('opens on the layout selected for printing', () => {
    const hook = renderHook(() => useLabelLayouts())
    act(() => {
      hook.result.current.saveLayout({ ...classicLayout(geometry), id: 'saved', name: 'Saved' })
      hook.result.current.select('saved')
    })
    render(
      <LabelLayoutEditor
        api={hook.result.current}
        geometry={geometry}
        samples={[withoutId]}
        pdfTemplate={{ template: 'avery5160' }}
        unit="in"
        onClose={vi.fn()}
      />
    )
    expect(screen.getByLabelText('Layout')).toHaveValue('saved')
    expect(screen.getByLabelText('Layout name')).toHaveValue('Saved')
  })

  it('fits a layout drawn on another label size to this one by its pins', async () => {
    const hook = renderHook(() => useLabelLayouts())
    // Classic as built for Avery L7160 (180 × 108.75 pt), edited on Avery 5160 (189 × 72 pt).
    const l7160 = classicLayout(labelGeometry('averyl7160', false, null))
    act(() => {
      hook.result.current.saveLayout({ ...l7160, id: 'saved', name: 'Saved' })
      hook.result.current.select('saved')
    })
    render(
      <LabelLayoutEditor
        api={hook.result.current}
        geometry={geometry}
        samples={[withoutId]}
        pdfTemplate={{ template: 'avery5160' }}
        unit="in"
        onClose={vi.fn()}
      />
    )
    // The set symbol is pinned to the right edge: 9 pt further right here. Its X field shows it.
    await userEvent.click(screen.getByLabelText('Show hidden blocks'))
    await userEvent.click(screen.getByRole('button', { name: /Icon block: Set symbol/ }))
    const symbol = l7160.blocks.find(b => b.id === 'set-symbol')!
    expect(screen.getByLabelText('X (in)')).toHaveValue(
      Math.round(((symbol.x + 9) / 72) * 1000) / 1000
    )
    // Fitting it is not an edit.
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('says when blocks have no room on this label and Save would remove them', () => {
    const hook = renderHook(() => useLabelLayouts())
    const classic = classicLayout(labelGeometry('averyl7160', false, null))
    const low = { ...classic.blocks[0], id: 'low', y: 90, h: 15 }
    act(() => {
      hook.result.current.saveLayout({
        ...classic,
        id: 'saved',
        name: 'Saved',
        blocks: [...classic.blocks, low],
      })
      hook.result.current.select('saved')
    })
    render(
      <LabelLayoutEditor
        api={hook.result.current}
        geometry={geometry}
        samples={[withoutId]}
        pdfTemplate={{ template: 'avery5160' }}
        unit="in"
        onClose={vi.fn()}
      />
    )
    expect(screen.getByText(/^1 block has no room on this label size/)).toBeInTheDocument()
  })

  it('adds a block from the palette and undoes it', async () => {
    setup()
    // Card count is empty on the sample, so its block is hidden: show hidden blocks.
    await userEvent.click(screen.getByLabelText('Show hidden blocks'))
    const base = frames().length
    await userEvent.click(palette('Card count'))
    expect(frames().length).toBe(base + 1)
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(frames().length).toBe(base)
  })

  it('edits the selected block and shows it on the label', async () => {
    setup()
    await userEvent.click(palette('Free text'))
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Hello' } })
    expect(within(dialog()).getByText('Hello')).toBeInTheDocument()
  })

  it('saves Classic changes as a new layout and selects it for printing', async () => {
    const { hook } = setup()
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    const input = screen.getByLabelText('New layout name')
    await userEvent.clear(input)
    await userEvent.type(input, 'Mine')
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    expect(hook.result.current.layouts.map(l => l.name)).toEqual(['Mine'])
    expect(hook.result.current.selectedLayout?.name).toBe('Mine')
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled()
  })

  it('asks before closing with unsaved changes', async () => {
    const { onClose } = setup()
    await userEvent.click(palette('Free text'))
    // Escape first clears the selection, then asks.
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByText(/discard unsaved changes/i)).not.toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.getByText(/discard unsaved changes/i)).toBeInTheDocument()
    // The safe choice has focus; Escape closes the question first.
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByText(/discard unsaved changes/i)).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('closes at once without changes', async () => {
    const { onClose } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('closes on Escape without changes', async () => {
    const { onClose } = setup()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('resets to the saved version', async () => {
    setup()
    const classicCount = frames().length
    await userEvent.click(palette('Free text'))
    expect(frames().length).toBe(classicCount + 1)
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(frames().length).toBe(classicCount)
  })

  it('deletes a saved layout and goes back to Classic', async () => {
    const { hook, rerender } = setup()
    act(() => {
      hook.result.current.saveLayout({ ...classicLayout(geometry), id: 'saved', name: 'Saved' })
    })
    rerender()
    await userEvent.selectOptions(screen.getByLabelText('Layout'), 'saved')
    rerender()
    expect(hook.result.current.selectedId).toBe('saved')
    expect(screen.getByLabelText('Layout name')).toHaveValue('Saved')
    await userEvent.click(screen.getByRole('button', { name: 'Delete layout' }))
    // The confirmation names the saved layout.
    await userEvent.click(screen.getByRole('button', { name: 'Delete Saved' }))
    rerender()
    expect(hook.result.current.layouts).toEqual([])
    expect(hook.result.current.selectedId).toBe('classic')
    expect(screen.getByLabelText('Layout')).toHaveValue('classic')
    expect(screen.getByLabelText('Layout')).toHaveFocus()
  })

  it('asks before opening another layout over unsaved changes', async () => {
    const { hook, rerender } = setup()
    act(() => {
      hook.result.current.saveLayout({ ...classicLayout(geometry), id: 'saved', name: 'Saved' })
    })
    rerender()
    await userEvent.click(palette('Free text'))
    await userEvent.selectOptions(screen.getByLabelText('Layout'), 'saved')
    expect(screen.getByText(/Open another layout/)).toBeInTheDocument()
    expect(screen.getByLabelText('Layout')).toHaveValue('classic')
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    rerender()
    expect(screen.getByLabelText('Layout')).toHaveValue('saved')
    expect(hook.result.current.selectedId).toBe('saved')
  })

  it('previews the real PDF for a sample with a set id', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    setup([withId])
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }))
    expect(screen.getByRole('region', { name: 'PDF preview' })).toBeInTheDocument()
    expect(generatePDF).toHaveBeenCalledWith(
      expect.objectContaining({
        viewMode: 'sets',
        setIds: ['set-1'],
        template: 'avery5160',
        placeholders: 0,
        labelLayout: expect.objectContaining({ version: 2 }),
      })
    )
    await userEvent.click(screen.getByRole('button', { name: 'Back to editor' }))
    expect(screen.queryByRole('region', { name: 'PDF preview' })).not.toBeInTheDocument()
    expect(frames().length).toBeGreaterThan(0)
  })

  it('leaves the PDF preview on Escape before closing', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    const { onClose } = setup([withId])
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'PDF preview' })).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  const threeSets: PrintInputs = {
    selectedSetIds: ['set-1', 'set-2', 'set-3'],
    quantities: { 'set-2': 2 },
    useCustomQuantity: true,
    templateId: 'avery5160',
    placeholders: 4,
    cropMarks: true,
  }

  it('previews every selected label with the unsaved layout', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    setup([withId], threeSets)
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }))
    expect(screen.getByText('4 selected labels with this layout')).toBeInTheDocument()
    expect(generatePDF).toHaveBeenCalledTimes(1)
    expect(generatePDF).toHaveBeenCalledWith(
      expect.objectContaining({
        setIds: ['set-1', 'set-2', 'set-2', 'set-3'],
        placeholders: 4,
        cropMarks: true,
        labelLayout: expect.objectContaining({
          blocks: expect.objectContaining({ length: classicLayout(geometry).blocks.length + 1 }),
        }),
      })
    )
  })

  it('stays on the edited label for the next preview', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    setup([withId], threeSets)
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }))
    await userEvent.click(screen.getByRole('button', { name: 'This label' }))
    await userEvent.click(screen.getByRole('button', { name: 'Back to editor' }))
    generatePDF.mockClear()
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }))
    expect(generatePDF).toHaveBeenCalledTimes(1)
    expect(generatePDF).toHaveBeenCalledWith(
      expect.objectContaining({ setIds: ['set-1'], placeholders: 0 })
    )
  })

  it('previews only the edited label with nothing selected', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    setup([withId], { ...threeSets, selectedSetIds: [] })
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }))
    expect(screen.queryByRole('button', { name: 'My labels' })).not.toBeInTheDocument()
    expect(generatePDF).toHaveBeenCalledWith(expect.objectContaining({ setIds: ['set-1'] }))
  })

  it('cannot preview the built-in sample, which has no set id', () => {
    setup([withoutId])
    expect(screen.getByRole('button', { name: 'Preview PDF' })).toBeDisabled()
  })

  it('imports a layout file and opens it', async () => {
    const { hook } = setup()
    const json = JSON.stringify({ ...classicLayout(geometry), id: 'x', name: 'Imported' })
    await userEvent.upload(
      screen.getByLabelText('Import layout file'),
      new File([json], 'imported.json', { type: 'application/json' })
    )
    expect(hook.result.current.layouts.map(l => l.name)).toEqual(['Imported'])
    expect(hook.result.current.selectedLayout?.name).toBe('Imported')
    expect(await screen.findByDisplayValue('Imported')).toBeInTheDocument()
  })

  it('says why an import was refused', async () => {
    const { hook } = setup()
    await userEvent.upload(
      screen.getByLabelText('Import layout file'),
      new File(['{"version":1}'], 'bad.json', { type: 'application/json' })
    )
    expect(await screen.findByText(/Can't import bad.json/)).toBeInTheDocument()
    expect(hook.result.current.layouts).toEqual([])
  })

  it('refuses an empty layout with a hint', async () => {
    setup()
    await userEvent.click(screen.getByLabelText('Show hidden blocks'))
    for (const frame of frames()) fireEvent.pointerDown(frame, { shiftKey: true })
    // The shortcut is ignored while the checkbox has focus: press Delete on a frame.
    act(() => frames()[0].focus())
    await userEvent.keyboard('{Delete}')
    expect(frames()).toHaveLength(0)
    expect(screen.getByText(/Add a field to start/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save as…' })).toBeDisabled()
  })

  it('asks to discard on Close with a block selected and changes', async () => {
    const { onClose } = setup()
    await userEvent.click(palette('Free text'))
    expect(screen.getByLabelText('Text')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByText(/discard unsaved changes/i)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes at once on Close with a block selected and no changes', async () => {
    const { onClose } = setup()
    fireEvent.pointerDown(frames()[0])
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('Close dismisses the open question and asks again', async () => {
    const { onClose } = setup()
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getAllByText(/discard unsaved changes/i)).toHaveLength(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('Close leaves the PDF preview and closes', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    const { onClose } = setup([withId])
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('treats a backdrop click like Close', async () => {
    const { onClose } = setup()
    await userEvent.click(palette('Free text'))
    fireEvent.mouseDown(dialog())
    fireEvent.click(dialog())
    expect(screen.getByText(/discard unsaved changes/i)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes a clean editor on a backdrop click with a block selected', () => {
    const { onClose } = setup()
    fireEvent.pointerDown(frames()[0])
    fireEvent.mouseDown(dialog())
    fireEvent.click(dialog())
    expect(onClose).toHaveBeenCalled()
  })

  it('Escape in the Save as form closes only the form', async () => {
    const { onClose } = setup()
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    expect(screen.getByLabelText('New layout name')).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByLabelText('New layout name')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save as…' })).toHaveFocus()
    // The block is still selected and nothing was asked or closed.
    expect(screen.getByLabelText('Text')).toBeInTheDocument()
    expect(screen.queryByText(/discard unsaved changes/i)).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('Escape in the delete confirmation closes only the confirmation', async () => {
    const { hook, onClose, rerender } = setup()
    act(() => {
      hook.result.current.saveLayout({ ...classicLayout(geometry), id: 'saved', name: 'Saved' })
    })
    rerender()
    await userEvent.selectOptions(screen.getByLabelText('Layout'), 'saved')
    rerender()
    await userEvent.click(screen.getByRole('button', { name: 'Delete layout' }))
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog', { name: 'Delete layout' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete layout' })).toHaveFocus()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('saves over an existing layout and leaves nothing to reset', async () => {
    const { hook, rerender } = setup()
    act(() => {
      hook.result.current.saveLayout({ ...classicLayout(geometry), id: 'saved', name: 'Saved' })
    })
    rerender()
    await userEvent.selectOptions(screen.getByLabelText('Layout'), 'saved')
    rerender()
    const blocks = hook.result.current.layouts[0].blocks.length
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(hook.result.current.layouts).toHaveLength(1)
    expect(hook.result.current.layouts[0].blocks).toHaveLength(blocks + 1)
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled()
  })

  it('offers neither Save nor Delete on Classic', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete layout' })).not.toBeInTheDocument()
  })

  it('makes the side columns inert while the PDF preview shows', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    setup([withId])
    expect(dialog().querySelectorAll('[inert]')).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }))
    expect(dialog().querySelectorAll('[inert]')).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Back to editor' }))
    expect(dialog().querySelectorAll('[inert]')).toHaveLength(0)
  })

  it('clears the success notice once the draft changes', async () => {
    setup()
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Saved My layout\./)
    await userEvent.click(palette('Free text'))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('keeps the status element mounted while there is no notice', () => {
    setup()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('freezes the draft controls while the PDF preview shows, but not Close', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    setup([withId])
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }))
    for (const name of ['Undo', 'Redo', 'Reset', 'Save as…', 'Delete layout']) {
      expect(screen.getByRole('button', { name })).toBeDisabled()
    }
    expect(screen.getByLabelText('Layout')).toBeDisabled()
    expect(screen.getByLabelText('Layout name')).toBeDisabled()
    expect(screen.getByLabelText('Import layout file')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Back to editor' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Back to editor' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled()
    expect(screen.getByLabelText('Layout name')).toBeEnabled()
  })

  it('freezes the draft controls while the discard question shows', async () => {
    setup()
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('alertdialog', { name: 'Unsaved changes' })).toBeInTheDocument()
    for (const name of ['Undo', 'Reset', 'Save as…']) {
      expect(screen.getByRole('button', { name })).toBeDisabled()
    }
    expect(screen.getByLabelText('Layout')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled()
  })

  it('does not undo the name right after Save as', async () => {
    setup()
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    expect(screen.getByLabelText('Layout name')).toHaveValue('My layout')
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    // The undone step is the added block, not the rename.
    expect(screen.getByLabelText('Layout name')).toHaveValue('My layout')
  })

  it('says why Duplicate does nothing at the block limit', async () => {
    setup()
    await fillToLimit()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    expect(screen.getByRole('status')).toHaveTextContent('A layout holds at most 40 blocks.')
  })

  it('says why Ctrl+D does nothing at the block limit', async () => {
    setup()
    await fillToLimit()
    fireEvent.keyDown(document.body, { key: 'd', ctrlKey: true })
    expect(screen.getByRole('status')).toHaveTextContent('A layout holds at most 40 blocks.')
  })

  it('shows a name error once, next to the name field', async () => {
    setup()
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    await userEvent.clear(screen.getByLabelText('Layout name'))
    const error = layoutNameError('') as string
    expect(screen.getAllByText(error)).toHaveLength(1)
    expect(screen.queryAllByRole('alert').map(a => a.textContent)).toEqual([])
  })

  it('handles shortcuts after focus falls to the body', async () => {
    setup()
    await userEvent.click(palette('Free text'))
    const base = frames().length
    ;(document.activeElement as HTMLElement | null)?.blur()
    fireEvent.keyDown(document.body, { key: 'Delete' })
    expect(frames().length).toBe(base - 1)
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    expect(frames().length).toBe(base)
  })

  it('still shows a non-name blocker while the name is invalid', async () => {
    setup()
    await userEvent.click(palette('Free text'))
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    await userEvent.click(screen.getByLabelText('Show hidden blocks'))
    fireEvent.pointerDown(frames()[0])
    for (const frame of frames().slice(1)) fireEvent.pointerDown(frame, { shiftKey: true })
    act(() => frames()[0].focus())
    await userEvent.keyboard('{Delete}')
    expect(frames()).toHaveLength(0)
    await userEvent.clear(screen.getByLabelText('Layout name'))
    expect(screen.getByText(/Add a field to start/)).toBeInTheDocument()
  })

  it('deletes and nudges from a focused block frame', async () => {
    setup()
    await userEvent.click(palette('Free text'))
    const frame = () => frames()[frames().length - 1]
    const left = () => frame().style.left
    act(() => frame().focus())
    const before = left()
    await userEvent.keyboard('{ArrowRight}')
    expect(left()).not.toBe(before)
    const base = frames().length
    act(() => frame().focus())
    await userEvent.keyboard('{Delete}')
    expect(frames()).toHaveLength(base - 1)
  })
})
