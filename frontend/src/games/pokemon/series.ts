import type { SetTypeMeta } from '../types'

/**
 * The series the sets come in, oldest first; the backend sends one as each set's type. Add a
 * new series here when its first set comes out: the filters hide one they don't know.
 */
const SERIES = [
  'Base',
  'Gym',
  'Neo',
  'E-Card',
  'EX',
  'POP',
  'Diamond & Pearl',
  'Platinum',
  'HeartGold & SoulSilver',
  'Black & White',
  'XY',
  'Sun & Moon',
  'Sword & Shield',
  'Scarlet & Violet',
  'Mega Evolution',
] as const

export const KNOWN_SERIES: readonly SetTypeMeta[] = [
  ...SERIES.map(name => ({ key: name, label: name, description: `Sets of the ${name} series` })),
  { key: 'Other', label: 'Other', description: "Promos, trainer kits and McDonald's sets" },
]
