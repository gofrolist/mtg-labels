import type { Rarity } from '../types'

interface RarityOption {
  id: Rarity
  label: string
  /** The color the PDF tints the set symbol on this rarity's labels. */
  color: string
}

/**
 * The rarities the Matrix tab can split a set into, in the order they print.
 * Mirrors the backend's `RARITIES` (`src/config.py`), which validates them and
 * owns the tint colors; Backend CI fails if the two differ
 * (backend/tests/unit/test_frontend_contract.py).
 */
export const RARITIES: readonly RarityOption[] = [
  { id: 'common', label: 'Common', color: '#1A1718' },
  { id: 'uncommon', label: 'Uncommon', color: '#707883' },
  { id: 'rare', label: 'Rare', color: '#A58E4A' },
  { id: 'mythic', label: 'Mythic', color: '#BF4427' },
]

export const RARITY_IDS: readonly Rarity[] = RARITIES.map(r => r.id)

/** Distinct rarities in print order, whatever order they were ticked in. */
export function sortRarities(rarities: readonly Rarity[]): Rarity[] {
  return RARITY_IDS.filter(id => rarities.includes(id))
}
