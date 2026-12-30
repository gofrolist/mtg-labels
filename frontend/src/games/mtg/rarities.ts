import type { RarityOption } from '../types'

/**
 * Mirrors the backend's profile (`backend/src/games.py`), which validates the rarities and
 * owns the codes and tint colors; Backend CI fails if the two differ
 * (backend/tests/unit/test_frontend_contract.py).
 */
export const RARITIES: readonly RarityOption[] = [
  { id: 'common', label: 'Common', code: 'C', color: '#1A1718' },
  { id: 'uncommon', label: 'Uncommon', code: 'U', color: '#707883' },
  { id: 'rare', label: 'Rare', code: 'R', color: '#A58E4A' },
  { id: 'mythic', label: 'Mythic', code: 'M', color: '#BF4427' },
]
