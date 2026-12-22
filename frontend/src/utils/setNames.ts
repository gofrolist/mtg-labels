/** What a set is called in the list and on labels. */
import { MAX_SET_NAME_INPUT_LENGTH } from '../constants/limits'
import { BUILT_IN_SET_NAMES } from '../constants/setNames'
import type { MTGSet } from '../types'

/** Set id → name. */
export type SetNames = Record<string, string>

const COMMANDER_SUFFIX = ' Commander'

/** The set's name until the user edits it. */
export function defaultSetName(set: MTGSet): string {
  const builtIn = BUILT_IN_SET_NAMES.get(set.name)
  if (builtIn !== undefined) return builtIn
  if (set.set_type === 'commander' && set.name.endsWith(COMMANDER_SUFFIX)) {
    return `CMDR ${set.name.slice(0, -COMMANDER_SUFFIX.length)}`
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

/** A typed name as it is stored: single spaces, no control characters, not too long. */
export function cleanSetName(text: string): string {
  const tidy = text
    .replace(/\s+/g, ' ')
    .replace(/\p{Cc}/gu, '')
    .trim()
  return limitSetName(tidy).trim()
}

/** The names a PDF must be told: those that differ from Scryfall's. */
export function printedSetNames(sets: MTGSet[], edits: SetNames): SetNames {
  const names: SetNames = {}
  for (const set of sets) {
    const name = displaySetName(set, edits)
    if (name !== set.name) names[set.id] = name
  }
  return names
}
