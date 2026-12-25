import { describe, it, expect, vi } from 'vitest'
import type { ComponentProps } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SetItem } from './SetItem'
import { UNPRINTABLE_NAME } from './SetNameField'
import type { MTGSet } from '../../types'
import { STORAGE_ERROR } from '../../hooks/useLabelLayouts'

const mockSet: MTGSet = {
  id: 'test-1',
  name: 'Test Set',
  code: 'TS1',
  set_type: 'expansion',
  card_count: 100,
  released_at: '2023-01-01',
  icon_svg_uri: 'https://example.com/icon.svg',
  scryfall_uri: 'https://scryfall.com/sets/ts1',
}

function renderItem(overrides: Partial<ComponentProps<typeof SetItem>> = {}) {
  const props = {
    set: mockSet,
    name: mockSet.name,
    isEdited: false,
    isSelected: false,
    quantity: 1,
    showQuantityInput: false,
    onToggle: vi.fn(),
    onQuantityChange: vi.fn(),
    onRename: vi.fn(() => true),
    onResetName: vi.fn(() => true),
    ...overrides,
  }
  render(<SetItem {...props} />)
  return { props, user: userEvent.setup() }
}

describe('SetItem', () => {
  it.each([true, false])('tints the row only while it is ticked (%s)', isSelected => {
    renderItem({ isSelected })
    const row = screen.getByRole('checkbox').closest('.check-row')
    expect(row).toBeInTheDocument()
    expect(row!.classList.contains('check-row-selected')).toBe(isSelected)
  })

  it('dims the pencil but not the reset button', () => {
    renderItem({ isEdited: true })
    expect(screen.getByRole('button', { name: /^Rename/ })).toHaveClass('check-row-action')
    expect(screen.getByRole('button', { name: /^Reset/ })).not.toHaveClass('check-row-action')
  })

  it('renders set name and code', () => {
    renderItem()
    expect(screen.getByText('Test Set')).toBeInTheDocument()
  })

  it('shows checked checkbox when selected', () => {
    renderItem({ isSelected: true })
    const checkbox = screen.getByRole('checkbox')
    expect(checkbox).toBeChecked()
  })

  it('calls onToggle when checkbox is clicked', () => {
    const { props } = renderItem()
    fireEvent.click(screen.getByRole('checkbox'))
    expect(props.onToggle).toHaveBeenCalledTimes(1)
    expect(props.onToggle).toHaveBeenCalledWith(mockSet.id)
  })

  it('shows quantity input when selected and showQuantityInput is true', () => {
    renderItem({ isSelected: true, quantity: 5, showQuantityInput: true })
    const input = screen.getByDisplayValue('5')
    expect(input).toBeInTheDocument()
  })

  it('calls onQuantityChange when quantity changes', () => {
    const { props } = renderItem({ isSelected: true, showQuantityInput: true })
    const input = screen.getByDisplayValue('1')
    fireEvent.change(input, { target: { value: '10' } })
    expect(props.onQuantityChange).toHaveBeenCalledWith(mockSet.id, 10)
  })
})

describe('SetItem renaming', () => {
  const pencil = () => screen.getByRole('button', { name: /^Rename/ })
  const field = () => screen.getByRole('textbox', { name: 'Name for Test Set' })

  it('saves with Enter and returns to the pencil without ticking the set', async () => {
    const { props, user } = renderItem({ name: 'Shown' })
    await user.click(pencil())
    expect(field()).toHaveFocus()
    expect(field()).toHaveValue('Shown')
    // The name starts selected, so typing replaces it.
    await user.keyboard('Mine{Enter}')
    expect(props.onRename).toHaveBeenCalledExactlyOnceWith(mockSet, 'Mine')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(pencil()).toHaveFocus()
    expect(props.onToggle).not.toHaveBeenCalled()
  })

  it('saves when the field loses focus', async () => {
    const { props, user } = renderItem()
    await user.click(pencil())
    await user.keyboard('Mine')
    await user.click(document.body)
    expect(props.onRename).toHaveBeenCalledExactlyOnceWith(mockSet, 'Mine')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('keeps the draft open when the window loses focus, not the field', async () => {
    const { props, user } = renderItem()
    await user.click(pencil())
    await user.keyboard('Mi')
    // Switching window or tab: blur and focus fire, but the field stays the active element.
    fireEvent.blur(field())
    expect(field()).toHaveFocus()
    expect(props.onRename).not.toHaveBeenCalled()
    const select = vi.spyOn(field() as HTMLInputElement, 'select')
    fireEvent.focus(field())
    expect(select).not.toHaveBeenCalled()
    // Not selected again, so the next key adds to the draft.
    await user.keyboard('ne{Enter}')
    expect(props.onRename).toHaveBeenCalledExactlyOnceWith(mockSet, 'Mine')
  })

  it.each(['Enter', 'Escape'])('leaves %s to an input method (key code 229)', async key => {
    const { props, user } = renderItem()
    await user.click(pencil())
    fireEvent.keyDown(field(), { key, keyCode: 229 })
    expect(field()).toBeInTheDocument()
    expect(props.onRename).not.toHaveBeenCalled()
  })

  it('cancels with Escape', async () => {
    const { props, user } = renderItem()
    await user.click(pencil())
    await user.keyboard('Mine{Escape}')
    expect(props.onRename).not.toHaveBeenCalled()
    expect(pencil()).toHaveFocus()
  })

  it('stays open and explains when the name cannot be stored', async () => {
    const { user } = renderItem({ onRename: () => false })
    await user.click(pencil())
    await user.keyboard('Mine{Enter}')
    expect(field()).toHaveValue('Mine')
    expect(screen.getByRole('alert')).toHaveTextContent(STORAGE_ERROR)
  })

  it('warns about characters labels cannot print, and still saves them', async () => {
    const { props, user } = renderItem()
    await user.click(pencil())
    expect(field()).not.toHaveAccessibleDescription()
    await user.keyboard('日本語セット')
    expect(field()).toHaveAccessibleDescription(UNPRINTABLE_NAME)
    expect(screen.getByRole('status')).toHaveTextContent(UNPRINTABLE_NAME)
    await user.keyboard('{Enter}')
    expect(props.onRename).toHaveBeenCalledExactlyOnceWith(mockSet, '日本語セット')
  })

  it('drops the warning once the name can be printed', async () => {
    const { user } = renderItem({ name: 'My 🎴' })
    await user.click(pencil())
    expect(screen.getByRole('status')).toHaveTextContent(UNPRINTABLE_NAME)
    await user.keyboard('Mine')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('stops at 64 characters', async () => {
    const { user } = renderItem()
    await user.click(pencil())
    await user.paste('x'.repeat(70))
    expect(field()).toHaveValue('x'.repeat(64))
  })

  it('marks and resets only an edited name', async () => {
    const { props, user } = renderItem({ name: 'Mine', isEdited: true })
    expect(screen.getByRole('img', { name: 'Edited name' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reset Mine' }))
    expect(props.onResetName).toHaveBeenCalledExactlyOnceWith('test-1')
    expect(pencil()).toHaveFocus()
  })

  it('does not mark a built-in name, and shows the official one in the tooltip', () => {
    renderItem({ name: 'CMDR Test' })
    expect(screen.queryByRole('img', { name: 'Edited name' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Reset/ })).not.toBeInTheDocument()
    expect(screen.getByTitle('CMDR Test (Test Set)')).toHaveTextContent('CMDR Test')
  })

  it('shows the name alone in the tooltip when it is the official one', () => {
    renderItem()
    expect(screen.getByTitle('Test Set')).toHaveTextContent('Test Set')
  })
})
