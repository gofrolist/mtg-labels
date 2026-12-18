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
  render(<EditorToolbar {...props} />)
  return props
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
})
