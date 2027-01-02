/** What a set is called in the list and on labels. */
import { GAME } from '@game'
import { MAX_SET_NAME_INPUT_LENGTH } from '../constants/limits'
import type { MTGSet } from '../types'
import { truncateSetName } from './layoutEngine/fields'

/** Set id → name. */
export type SetNames = Record<string, string>

/** The set's name until the user edits it. Only a name the game's rule makes is cut to the length limit. */
export function defaultSetName(set: MTGSet): string {
  const builtIn = GAME.setNames.get(set.name)
  if (builtIn !== undefined) return builtIn
  const short = GAME.shortSetName(set)
  return short === null ? set.name : limitSetName(short)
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
 * An edit equal to Scryfall's counts, as the backend cuts an unsent long name. With
 * `wholeNames`, for labels with room for them, so do the long names it would cut.
 */
export function printedSetNames(sets: MTGSet[], edits: SetNames, wholeNames = false): SetNames {
  const names: SetNames = {}
  for (const set of sets) {
    const name = displaySetName(set, edits)
    const cut = wholeNames && truncateSetName(set.name) !== set.name
    if (edits[set.id] !== undefined || name !== set.name || cut) {
      names[set.id] = limitSetName(name)
    }
  }
  return names
}
