import { useEffect, type Dispatch, type RefObject } from 'react'
import type { EditorAction } from './editorState'

/** Arrow-key steps, as fractions of the label: 1 %, and 5 % with Shift. */
export const NUDGE = 0.01
export const NUDGE_LARGE = 0.05

type ShortcutKey = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  )
}

/** The editor action a key press stands for, or null. */
export function shortcutAction(e: ShortcutKey): EditorAction | null {
  const mod = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()
  if (mod && key === 'z') return { type: e.shiftKey ? 'redo' : 'undo' }
  if (mod && key === 'y') return { type: 'redo' }
  if (mod && key === 'd') return { type: 'duplicate' }
  if (mod || e.altKey) return null
  const step = e.shiftKey ? NUDGE_LARGE : NUDGE
  switch (e.key) {
    case 'ArrowLeft':
      return { type: 'nudge', dx: -step, dy: 0 }
    case 'ArrowRight':
      return { type: 'nudge', dx: step, dy: 0 }
    case 'ArrowUp':
      return { type: 'nudge', dx: 0, dy: -step }
    case 'ArrowDown':
      return { type: 'nudge', dx: 0, dy: step }
    case 'Delete':
    case 'Backspace':
      return { type: 'remove' }
    default:
      return null
  }
}

/** The editor's keyboard shortcuts, for keys pressed inside `root` and not in a form field. */
export function useEditorShortcuts(
  root: RefObject<HTMLElement | null>,
  dispatch: Dispatch<EditorAction>,
  enabled: boolean
) {
  useEffect(() => {
    const element = root.current
    if (!element || !enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const action = shortcutAction(e)
      if (!action) return
      // Ctrl/Cmd+D would bookmark the page; arrows would scroll it.
      e.preventDefault()
      dispatch(action)
    }
    element.addEventListener('keydown', onKeyDown)
    return () => element.removeEventListener('keydown', onKeyDown)
  }, [root, dispatch, enabled])
}
