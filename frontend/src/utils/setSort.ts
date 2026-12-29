import type { SetSort } from '../constants/setSorts'
import type { MTGSet } from '../types'
import { displaySetName, type SetNames } from './setNames'

// Numeric, so "Magic 2010" and "Jumpstart 2" sort by their number.
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** Oldest first; a set without a date goes last. */
function compareReleased(a: MTGSet, b: MTGSet): number {
  if (!a.released_at || !b.released_at) return Number(!a.released_at) - Number(!b.released_at)
  return collator.compare(a.released_at, b.released_at)
}

/**
 * `sets` in the chosen order, ties as they came. 'newest' is the order Scryfall lists them in.
 * Names are the ones shown (`edits` are the user's own).
 */
export function sortSets(sets: MTGSet[], sort: SetSort, edits: SetNames = {}): MTGSet[] {
  const byName = (a: MTGSet, b: MTGSet) =>
    collator.compare(displaySetName(a, edits), displaySetName(b, edits))
  switch (sort) {
    case 'newest':
      return sets
    case 'oldest':
      return [...sets].sort(compareReleased)
    case 'name':
      return [...sets].sort(byName)
    case 'name-desc':
      return [...sets].sort((a, b) => byName(b, a))
    case 'code':
      return [...sets].sort((a, b) => collator.compare(a.code, b.code))
  }
}
