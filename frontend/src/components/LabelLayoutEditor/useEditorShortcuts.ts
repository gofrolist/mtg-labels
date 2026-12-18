import { useEffect, type Dispatch, type RefObject } from 'react'
import type { EditorAction } from './editorState'

/** Arrow-key steps, as fractions of the label: 1 %, and 5 % with Shift. */
/** How far an arrow key moves the selection (points; with Shift: NUDGE_LARGE). */
export const NUDGE = 1
export const NUDGE_LARGE = 5

type ShortcutKey = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>

/** Inputs without text: they have no undo of their own. */
const TEXTLESS_INPUTS = new Set(['checkbox', 'radio', 'file', 'button'])

function isTyping(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return !TEXTLESS_INPUTS.has(target.type)
  return (
    target instanceof HTMLElement && (target.isContentEditable || target.tagName === 'TEXTAREA')
  )
}

/** Keys a focused button, link, checkbox or select keeps for itself (Delete, Backspace, arrows). */
const OWN_KEYS = new Set(['Delete', 'Backspace', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])

function isActivatable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('button, a[href], input, select') !== null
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

/**
 * The editor's keyboard shortcuts. They listen on `document`, because focus falls to <body>
 * when the canvas is clicked or a block is dragged; they act for keys pressed there or inside
 * `root`, not in a text field, and not Delete/arrows on a button, link, checkbox or select.
 */
export function useEditorShortcuts(
  root: RefObject<HTMLElement | null>,
  dispatch: Dispatch<EditorAction>,
  enabled: boolean
) {
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      const inside =
        e.target === document.body ||
        (e.target instanceof Node && !!root.current?.contains(e.target))
      if (!inside || isTyping(e.target)) return
      const action = shortcutAction(e)
      if (!action) return
      if (OWN_KEYS.has(e.key) && isActivatable(e.target)) return
      // Ctrl/Cmd+D would bookmark the page; arrows would scroll it.
      e.preventDefault()
      dispatch(action)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [root, dispatch, enabled])
}
