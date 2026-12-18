import { describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FIELD_MIME, FieldPalette, type InsertTarget } from './FieldPalette'

function setup(insert: InsertTarget = null) {
  const onAdd = vi.fn()
  const insertRef = createRef<InsertTarget>() as { current: InsertTarget }
  insertRef.current = insert
  render(<FieldPalette onAdd={onAdd} insertRef={insertRef} />)
  return { onAdd }
}

describe('FieldPalette', () => {
  it('lists the fields in groups', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Divider' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set code' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Free text' })).toBeInTheDocument()
  })

  it('adds a block when clicked', async () => {
    const { onAdd } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Set code' }))
    expect(onAdd).toHaveBeenCalledWith('code')
  })

  it('inserts the token into a focused template instead', async () => {
    const insert = vi.fn()
    const { onAdd } = setup(insert)
    await userEvent.click(screen.getByRole('button', { name: 'Release date' }))
    expect(insert).toHaveBeenCalledWith('{released}')
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('leaves the press alone while a template is focused, so the field can be dragged', () => {
    setup(vi.fn())
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Set code' }))).toBe(true)
  })

  it('still adds icons while a template is focused', async () => {
    const insert = vi.fn()
    const { onAdd } = setup(insert)
    await userEvent.click(screen.getByRole('button', { name: 'Set symbol' }))
    expect(onAdd).toHaveBeenCalledWith('set_symbol')
    expect(insert).not.toHaveBeenCalled()
  })

  it('carries the field when dragged', () => {
    setup()
    const setData = vi.fn()
    fireEvent.dragStart(screen.getByRole('button', { name: 'Mana symbol' }), {
      dataTransfer: { setData, effectAllowed: '' },
    })
    expect(setData).toHaveBeenCalledWith(FIELD_MIME, 'mana_symbol')
  })
})
