import { GAME } from '@game'
import type { SetTypeMeta } from '../games/types'

const META_BY_KEY: Record<string, SetTypeMeta> = Object.fromEntries(
  GAME.setTypes.map(t => [t.key, t])
)

/** A set type's label and description; one the app doesn't know shows as its raw key. */
export function getSetTypeMeta(key: string): SetTypeMeta {
  return META_BY_KEY[key] ?? { key, label: key, description: '' }
}
