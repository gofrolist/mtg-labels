import { useEffect, useState } from 'react'
import { FONT_IDS } from '../../types/labelLayout'

/**
 * Whether any bundled label font failed to load: the canvas then draws with a
 * fallback font, and the PDF (which embeds its own) can differ from it.
 */
export function useFontsFailed(): boolean {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.load) return
    let live = true
    void Promise.all(FONT_IDS.map(id => document.fonts.load(`12px "${id}"`))).then(
      faces => {
        if (live && faces.some(found => found.length === 0)) setFailed(true)
      },
      () => {
        if (live) setFailed(true)
      }
    )
    return () => {
      live = false
    }
  }, [])
  return failed
}
