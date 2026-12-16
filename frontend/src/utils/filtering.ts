import type { MTGSet, SetFilterPreferences } from '../types'
import {
  DEFAULT_IGNORED_SET_CODES,
  DEFAULT_MINIMUM_SET_SIZE,
  DEFAULT_SET_TYPES,
} from '../constants/setFilterDefaults'

export function applyFilters(sets: MTGSet[], prefs: SetFilterPreferences): MTGSet[] {
  const ignored = new Set(prefs.ignoredSetCodes.map(c => c.toLowerCase()))
  const active = new Set(prefs.activeSetTypes)
  return sets.filter(s => {
    if (!active.has(s.set_type)) return false
    if (ignored.has(s.code.toLowerCase())) return false
    if ((s.card_count ?? 0) < prefs.minimumSetSize) return false
    return true
  })
}

/** Whether `a` and `b` hold the same strings, in any order (neither has duplicates). */
export function sameElements(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  const setB = new Set(b)
  return a.every(x => setB.has(x))
}

/** Whether the set filter differs from the defaults (the header shows a dot when it does). */
export function isSetFilterModified(prefs: SetFilterPreferences): boolean {
  if (prefs.minimumSetSize !== DEFAULT_MINIMUM_SET_SIZE) return true
  if (!sameElements(prefs.activeSetTypes, DEFAULT_SET_TYPES)) return true
  return !sameElements(
    prefs.ignoredSetCodes.map(c => c.toLowerCase()),
    DEFAULT_IGNORED_SET_CODES
  )
}
