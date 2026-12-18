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
    <>
      <div ref={root}>
        <div tabIndex={-1}>Canvas</div>
        <button type="button">Block</button>
        <input aria-label="Name" />
        <input type="checkbox" aria-label="Lock" />
        <select aria-label="Font" />
      </div>
      <p>Elsewhere</p>
    </>
  )
}

describe('useEditorShortcuts', () => {
  it('acts on keys pressed inside the editor', () => {
    const dispatch = vi.fn()
    render(<Harness dispatch={dispatch} />)
    fireEvent.keyDown(screen.getByText('Canvas'), { key: 'Delete' })
    expect(dispatch).toHaveBeenCalledWith({ type: 'remove' })
  })

  it('acts when focus has fallen to the body', () => {
    const dispatch = vi.fn()
    render(<Harness dispatch={dispatch} />)
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    fireEvent.keyDown(document.body, { key: 'Delete' })
    expect(dispatch.mock.calls.map(c => (c[0] as { type: string }).type)).toEqual([
      'undo',
      'nudge',
      'remove',
    ])
  })

  it('ignores keys pressed in an unrelated element outside the editor', () => {
    const dispatch = vi.fn()
    render(<Harness dispatch={dispatch} />)
    fireEvent.keyDown(screen.getByText('Elsewhere'), { key: 'Delete' })
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('leaves Delete and the arrows to a focused button', () => {
    const dispatch = vi.fn()
    render(<Harness dispatch={dispatch} />)
    fireEvent.keyDown(screen.getByRole('button'), { key: 'Delete' })
    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowRight' })
    expect(dispatch).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole('button'), { key: 'z', ctrlKey: true })
    expect(dispatch).toHaveBeenCalledWith({ type: 'undo' })
  })

  it.each(['Lock', 'Font'])('undoes from %s, which has no undo of its own', name => {
    const dispatch = vi.fn()
    render(<Harness dispatch={dispatch} />)
    fireEvent.keyDown(screen.getByLabelText(name), { key: 'ArrowDown' })
    fireEvent.keyDown(screen.getByLabelText(name), { key: 'Delete' })
    expect(dispatch).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByLabelText(name), { key: 'z', ctrlKey: true })
    expect(dispatch).toHaveBeenCalledWith({ type: 'undo' })
  })

  it('ignores keys typed in an input', () => {
    const dispatch = vi.fn()
    render(<Harness dispatch={dispatch} />)
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Backspace' })
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'z', ctrlKey: true })
    expect(dispatch).not.toHaveBeenCalled()
  })
})
