import { useEffect, useState } from 'react'

/** How long typing must pause before a search opens the groups it matched. Average typing leaves
 *  about 300 ms between letters, so a shorter wait would open them on the first one. */
export const SEARCH_EXPAND_DELAY_MS = 500

/**
 * True once typing in the search box has paused, then until the search is cleared.
 *
 * The list filters on every keystroke; only opening the matching groups waits for this, so
 * they open once, on what the user meant to type, and not on its first letter. Editing the
 * query afterwards leaves them open.
 */
export function useSearchSettled(query: string): boolean {
  const searching = query.trim() !== ''
  const [settled, setSettled] = useState(false)
  if (!searching && settled) setSettled(false)

  useEffect(() => {
    if (!searching || settled) return
    const timer = setTimeout(() => setSettled(true), SEARCH_EXPAND_DELAY_MS)
    return () => clearTimeout(timer)
  }, [query, searching, settled])

  return searching && settled
}
