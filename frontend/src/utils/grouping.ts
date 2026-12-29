import { DEFAULT_SET_SORT, type SetSort } from '../constants/setSorts'
import type { MTGSet } from '../types'
import { displaySetName, type SetNames } from './setNames'
import { sortSets } from './setSort'

/**
 * Group sets by their set_type, each group in the chosen order. The groups themselves
 * keep the order of `sets`, so they stay put when the sort changes.
 */
export function groupSetsByType(
  sets: MTGSet[],
  sort: SetSort = DEFAULT_SET_SORT,
  edits: SetNames = {}
): Record<string, MTGSet[]> {
  const grouped: Record<string, MTGSet[]> = {}

  for (const set of sets) {
    const type = set.set_type || 'Other'
    if (!grouped[type]) {
      grouped[type] = []
    }
    grouped[type].push(set)
  }
  for (const type of Object.keys(grouped)) {
    grouped[type] = sortSets(grouped[type], sort, edits)
  }

  return grouped
}

/**
 * Filter sets by search query (case-insensitive, surrounding whitespace
 * ignored: mobile autocomplete often leaves a trailing space).
 * Matches the name shown (`edits` are the user's own), Scryfall's name and the set code.
 */
export function filterSetsByQuery(sets: MTGSet[], query: string, edits: SetNames = {}): MTGSet[] {
  const lowerQuery = query.trim().toLowerCase()
  if (!lowerQuery) {
    return sets
  }

  return sets.filter(set =>
    [displaySetName(set, edits), set.name, set.code].some(text =>
      text.toLowerCase().includes(lowerQuery)
    )
  )
}

/**
 * Filter card types by search query (case-insensitive, trimmed). A color name match
 * keeps all of that color's types; colors left with no types are dropped.
 */
export function filterTypesByQuery(
  cardTypes: Record<string, string[]>,
  query: string
): Record<string, string[]> {
  const lowerQuery = query.trim().toLowerCase()
  if (!lowerQuery) return cardTypes
  const result: Record<string, string[]> = {}
  for (const [color, types] of Object.entries(cardTypes)) {
    const filtered = types.filter(
      type => type.toLowerCase().includes(lowerQuery) || color.toLowerCase().includes(lowerQuery)
    )
    if (filtered.length > 0) {
      result[color] = filtered
    }
  }
  return result
}
