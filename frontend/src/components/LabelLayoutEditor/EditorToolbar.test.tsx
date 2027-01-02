import { describe, expect, it, vi } from 'vitest'
import { createRef, type ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EditorToolbar } from './EditorToolbar'
import { layoutOf, textBlock } from './testLayouts'

const saved = layoutOf([textBlock()], { id: 'mine', name: 'Mine' })

function setup(overrides: Partial<ComponentProps<typeof EditorToolbar>> = {}) {
  const props: ComponentProps<typeof EditorToolbar> = {
    titleId: 't',
    closeRef: createRef(),
    builtInName: 'Classic',
    layouts: [saved],
    sourceId: 'mine',
    onPick: vi.fn(),
    name: 'Mine',
    onNameChange: vi.fn(),
    canUndo: true,
    canRedo: false,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    dirty: true,
    saveBlocker: null,
    onSave: vi.fn(),
    onSaveAs: vi.fn(),
    onDelete: vi.fn(),
    onReset: vi.fn(),
    onExport: vi.fn(),
    onImport: vi.fn(),
    previewBlocker: null,
    onPreview: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  }
  const view = render(<EditorToolbar {...props} />)
  return Object.assign(props, {
    rerenderWith: (next: Partial<ComponentProps<typeof EditorToolbar>>) =>
      view.rerender(<EditorToolbar {...props} {...next} />),
  })
}

describe('EditorToolbar', () => {
  it('saves a saved layout in place', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(props.onSave).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled()
  })

  it('only saves Classic under a new name', async () => {
    const props = setup({ sourceId: 'classic', name: 'Classic' })
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    expect(screen.getByText(/Classic is built in/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    const input = screen.getByLabelText('New layout name')
    await userEvent.clear(input)
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    expect(props.onSaveAs).not.toHaveBeenCalled()
    expect(screen.getByText('Use 1 to 80 characters')).toBeInTheDocument()
    await userEvent.type(input, 'Tall labels')
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    expect(props.onSaveAs).toHaveBeenCalledWith('Tall labels')
  })

  it('explains why the draft cannot be saved', () => {
    setup({ saveBlocker: 'Add a block first' })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute(
      'title',
      'Add a block first'
    )
  })

  it('confirms before deleting', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Delete layout' }))
    expect(props.onDelete).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Delete Mine' }))
    expect(props.onDelete).toHaveBeenCalled()
  })

  it('cannot delete or reset a clean Classic draft', () => {
    setup({ sourceId: 'classic', dirty: false })
    expect(screen.queryByRole('button', { name: 'Delete layout' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled()
  })

  it('picks a layout, renames and imports', async () => {
    const props = setup()
    await userEvent.selectOptions(screen.getByLabelText('Layout'), 'classic')
    expect(props.onPick).toHaveBeenCalledWith('classic')
    await userEvent.type(screen.getByLabelText('Layout name'), '!')
    expect(props.onNameChange).toHaveBeenLastCalledWith('Mine!')
    const file = new File(['{}'], 'l.json', { type: 'application/json' })
    await userEvent.upload(screen.getByLabelText('Import layout file'), file)
    expect(props.onImport).toHaveBeenCalledWith(file)
  })

  it('previews only when it can', () => {
    setup({ previewBlocker: 'Pick a set to preview the PDF' })
    const button = screen.getByRole('button', { name: 'Preview PDF' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('title', 'Pick a set to preview the PDF')
  })

  it('drops the delete confirmation when Classic is picked', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Delete layout' }))
    props.rerenderWith({ sourceId: 'classic', name: 'Classic' })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByText(/Delete Classic/)).not.toBeInTheDocument()
    expect(props.onDelete).not.toHaveBeenCalled()
  })

  it('drops the delete confirmation when another saved layout is picked', async () => {
    const other = layoutOf([textBlock()], { id: 'other', name: 'Other' })
    const props = setup({ layouts: [saved, other] })
    await userEvent.click(screen.getByRole('button', { name: 'Delete layout' }))
    props.rerenderWith({ sourceId: 'other', name: 'Other' })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Other' })).not.toBeInTheDocument()
  })

  it('names the saved layout, not the edited draft name', async () => {
    setup({ name: 'Half-typed' })
    await userEvent.click(screen.getByRole('button', { name: 'Delete layout' }))
    expect(screen.getByText('Delete Mine from this browser?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete Mine' })).toBeInTheDocument()
  })

  it('focuses Keep it first and returns focus to Delete layout when kept', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Delete layout' }))
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(props.onDelete).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Delete layout' })).toHaveFocus()
  })

  it('links an empty Save as name to its alert and restores focus on cancel', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    const input = screen.getByLabelText('New layout name')
    await userEvent.clear(input)
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Use 1 to 80 characters')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', alert.id)
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Save as…' })).toHaveFocus()
  })

  it('closes Save as when another layout is picked', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    props.rerenderWith({ sourceId: 'classic', name: 'Classic' })
    expect(screen.queryByLabelText('New layout name')).not.toBeInTheDocument()
  })

  it('freezes an open Save as form', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    props.rerenderWith({ frozen: true })
    expect(screen.getByLabelText('New layout name')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save copy' })).toBeDisabled()
  })

  it('freezes an open Delete confirmation', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Delete layout' }))
    props.rerenderWith({ frozen: true })
    expect(screen.getByRole('button', { name: 'Delete Mine' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeDisabled()
  })
})
