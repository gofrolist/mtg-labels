import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { SetNames } from '../utils/setNames'

/** What ends a press: a drag or a context menu can swallow the mouseup. */
const PRESS_ENDS = ['mouseup', 'dragend', 'contextmenu']

/**
 * The names the list is sorted and searched by: `setNames`, except that a change made while
 * the mouse button is down waits for the click. Pressing the mouse elsewhere saves a rename,
 * and if that moved the rows at once, the button would come up over another row and the
 * browser would drop the click.
 */
export function useListNames(setNames: SetNames): SetNames {
  const [listNames, setListNames] = useState(setNames)
  const pressed = useRef(false)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      pressed.current = e.button === 0
    }
    const onUp = () => {
      pressed.current = false
    }
    window.addEventListener('mousedown', onDown, true)
    PRESS_ENDS.forEach(type => window.addEventListener(type, onUp, true))
    return () => {
      window.removeEventListener('mousedown', onDown, true)
      PRESS_ENDS.forEach(type => window.removeEventListener(type, onUp, true))
    }
  }, [])

  // A layout effect, so a rename by keyboard moves its row before focus goes back to it.
  useLayoutEffect(() => {
    if (!pressed.current) {
      setListNames(setNames)
      return
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    // Before the click reaches its button, so that PDF prints in the new order.
    const settle = () => flushSync(() => setListNames(setNames))
    // No click follows when the button comes up over something else.
    const settleLater = () => {
      timer ??= setTimeout(settle)
    }
    const once = { capture: true, once: true }
    window.addEventListener('click', settle, once)
    PRESS_ENDS.forEach(type => window.addEventListener(type, settleLater, once))
    return () => {
      clearTimeout(timer)
      window.removeEventListener('click', settle, true)
      PRESS_ENDS.forEach(type => window.removeEventListener(type, settleLater, true))
    }
  }, [setNames])

  return listNames
}
