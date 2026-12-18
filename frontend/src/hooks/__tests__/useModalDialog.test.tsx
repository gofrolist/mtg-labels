import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { useModalDialog } from '../useModalDialog'

function Dialog() {
  const { dialogRef } = useModalDialog(() => {})
  return (
    <div ref={dialogRef}>
      <button type="button">First</button>
      <button type="button">Last</button>
      <div inert>
        <button type="button">Inert</button>
      </div>
    </div>
  )
}

describe('useModalDialog focus trap', () => {
  it('wraps Tab from the last focusable outside an inert subtree', () => {
    render(<Dialog />)
    screen.getByText('Last').focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(screen.getByText('First')).toHaveFocus()
  })

  it('wraps Shift+Tab from the first focusable to the last non-inert one', () => {
    render(<Dialog />)
    screen.getByText('First').focus()
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(screen.getByText('Last')).toHaveFocus()
  })
})
