import type { RarityOption } from '../types'

/**
 * Mirrors the backend's profile (`backend/src/games.py`), which validates the rarities and
 * owns the codes; Backend CI fails if the two differ
 * (backend/tests/unit/test_frontend_contract.py).
 */
export const RARITIES: readonly RarityOption[] = [
  { id: 'common', label: 'Common', code: 'C' },
  { id: 'uncommon', label: 'Uncommon', code: 'U' },
  { id: 'rare', label: 'Rare', code: 'R' },
  { id: 'holo-rare', label: 'Holo Rare', code: 'H' },
  { id: 'double-rare', label: 'Double Rare', code: 'RR' },
  { id: 'ace-spec-rare', label: 'ACE SPEC Rare', code: 'ACE' },
  { id: 'ultra-rare', label: 'Ultra Rare', code: 'UR' },
  { id: 'shiny-rare', label: 'Shiny Rare', code: 'SHR' },
  { id: 'shiny-ultra-rare', label: 'Shiny Ultra Rare', code: 'SHU' },
  { id: 'mega-attack-rare', label: 'Mega Attack Rare', code: 'MAR' },
  { id: 'illustration-rare', label: 'Illustration Rare', code: 'IR' },
  { id: 'special-illustration-rare', label: 'Special Illustration Rare', code: 'SIR' },
  { id: 'hyper-rare', label: 'Hyper Rare', code: 'HR' },
  { id: 'black-white-rare', label: 'Black White Rare', code: 'BWR' },
  { id: 'mega-hyper-rare', label: 'Mega Hyper Rare', code: 'MHR' },
  { id: 'secret-rare', label: 'Secret Rare', code: 'SCR' },
]
