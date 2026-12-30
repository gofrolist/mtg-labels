import { GAME } from '@game'
import type { Rarity } from '../types'

export const RARITY_IDS: readonly Rarity[] = GAME.rarities.map(r => r.id)

/** Distinct rarities in print order, whatever order they were ticked in. */
export function sortRarities(rarities: readonly Rarity[]): Rarity[] {
  return RARITY_IDS.filter(id => rarities.includes(id))
}
