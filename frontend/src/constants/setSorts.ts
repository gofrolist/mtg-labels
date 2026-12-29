/** The orders the Sets tab offers, in the order they are listed. Labels print in the same order. */
export const SET_SORTS = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'name', label: 'Name A–Z' },
  { id: 'name-desc', label: 'Name Z–A' },
  { id: 'code', label: 'Set code A–Z' },
] as const

export type SetSort = (typeof SET_SORTS)[number]['id']

export const SET_SORT_IDS: readonly SetSort[] = SET_SORTS.map(s => s.id)

export const DEFAULT_SET_SORT: SetSort = 'newest'
