import { describe, expect, it, vi } from 'vitest'
import { useRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { NUDGE, NUDGE_LARGE, shortcutAction, useEditorShortcuts } from './useEditorShortcuts'

const key = (
  k: string,
  mods: Partial<Record<'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}
) => ({
  key: k,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
})

describe('shortcutAction', () => {
  it('nudges with the arrows', () => {
    expect(shortcutAction(key('ArrowLeft'))).toEqual({ type: 'nudge', dx: -NUDGE, dy: 0 })
    expect(shortcutAction(key('ArrowDown', { shiftKey: true }))).toEqual({
      type: 'nudge',
      dx: 0,
      dy: NUDGE_LARGE,
    })
  })

  it('maps the editing shortcuts', () => {
    expect(shortcutAction(key('Delete'))).toEqual({ type: 'remove' })
    expect(shortcutAction(key('Backspace'))).toEqual({ type: 'remove' })
    expect(shortcutAction(key('d', { metaKey: true }))).toEqual({ type: 'duplicate' })
    expect(shortcutAction(key('z', { ctrlKey: true }))).toEqual({ type: 'undo' })
    expect(shortcutAction(key('Z', { metaKey: true, shiftKey: true }))).toEqual({ type: 'redo' })
    expect(shortcutAction(key('y', { ctrlKey: true }))).toEqual({ type: 'redo' })
  })

  it('leaves other keys alone', () => {
    expect(shortcutAction(key('a'))).toBeNull()
    expect(shortcutAction(key('ArrowLeft', { altKey: true }))).toBeNull()
    expect(shortcutAction(key('ArrowLeft', { ctrlKey: true }))).toBeNull()
    expect(shortcutAction(key('Escape'))).toBeNull()
  })
})

function Harness({ dispatch }: { dispatch: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  useEditorShortcuts(root, dispatch, true)
  return (
    <div ref={root}>
      <button type="button">Block</button>
      <input aria-label="Name" />
    </div>
  )
}

describe('useEditorShortcuts', () => {
  it('acts on keys pressed inside the editor', () => {
    const dispatch = vi.fn()
    render(<Harness dispatch={dispatch} />)
    fireEvent.keyDown(screen.getByRole('button'), { key: 'Delete' })
    expect(dispatch).toHaveBeenCalledWith({ type: 'remove' })
  })

  it('ignores keys typed in an input', () => {
    const dispatch = vi.fn()
    render(<Harness dispatch={dispatch} />)
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Backspace' })
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'z', ctrlKey: true })
    expect(dispatch).not.toHaveBeenCalled()
  })
})
