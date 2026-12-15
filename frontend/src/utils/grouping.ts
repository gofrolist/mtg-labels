import type { MTGSet } from '../types'

/**
 * Group sets by their set_type.
 */
export function groupSetsByType(sets: MTGSet[]): Record<string, MTGSet[]> {
  const grouped: Record<string, MTGSet[]> = {}

  for (const set of sets) {
    const type = set.set_type || 'Other'
    if (!grouped[type]) {
      grouped[type] = []
    }
    grouped[type].push(set)
  }

  return grouped
}

/**
 * Filter sets by search query (case-insensitive).
 * Matches against set name and code.
 */
export function filterSetsByQuery(sets: MTGSet[], query: string): MTGSet[] {
  if (!query.trim()) {
    return sets
  }

  const lowerQuery = query.toLowerCase()

  return sets.filter(
    set =>
      set.name.toLowerCase().includes(lowerQuery) || set.code.toLowerCase().includes(lowerQuery)
  )
}

/**
 * Filter card types by search query (case-insensitive). A color name match
 * keeps all of that color's types; colors left with no types are dropped.
 */
export function filterTypesByQuery(
  cardTypes: Record<string, string[]>,
  query: string
): Record<string, string[]> {
  if (!query.trim()) return cardTypes
  const lowerQuery = query.toLowerCase()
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
