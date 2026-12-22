/** What a set is called in the list and on labels. */
import { MAX_SET_NAME_INPUT_LENGTH } from '../constants/limits'
import { BUILT_IN_SET_NAMES } from '../constants/setNames'
import type { MTGSet } from '../types'

/** Set id → name. */
export type SetNames = Record<string, string>

const COMMANDER_SUFFIX = ' Commander'

/** The set's name until the user edits it. Only a "CMDR X" result is cut to the length limit. */
export function defaultSetName(set: MTGSet): string {
  const builtIn = BUILT_IN_SET_NAMES.get(set.name)
  if (builtIn !== undefined) return builtIn
  if (set.set_type === 'commander' && set.name.endsWith(COMMANDER_SUFFIX)) {
    return limitSetName(`CMDR ${set.name.slice(0, -COMMANDER_SUFFIX.length)}`)
  }
  return set.name
}

/** The user's name for the set, else its default. */
export function displaySetName(set: MTGSet, edits: SetNames): string {
  return edits[set.id] ?? defaultSetName(set)
}

/** `text` cut to the longest name allowed, never through the middle of a character. */
export function limitSetName(text: string): string {
  return Array.from(text).slice(0, MAX_SET_NAME_INPUT_LENGTH).join('')
}

/**
 * A typed name as it is stored: single spaces, no control characters or lone surrogates,
 * not too long. Control characters go before whitespace is collapsed, so 'a \u0007 b' does
 * not keep two spaces; those that are whitespace, like a tab, become a space.
 */
export function cleanSetName(text: string): string {
  const tidy = text
    .replace(/(?!\s)[\p{Cc}\p{Cs}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  return limitSetName(tidy).trim()
}

/**
 * The names a PDF must be told: those the user edited and those that differ from Scryfall's.
 * An edit equal to Scryfall's counts, as the backend cuts an unsent long name.
 */
export function printedSetNames(sets: MTGSet[], edits: SetNames): SetNames {
  const names: SetNames = {}
  for (const set of sets) {
    const name = displaySetName(set, edits)
    if (edits[set.id] !== undefined || name !== set.name) names[set.id] = name
  }
  return names
}
