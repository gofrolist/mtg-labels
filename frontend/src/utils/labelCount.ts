/**
 * Number of physical label items a selection will generate.
 *
 * Each selected set/type produces one label per copy (its custom quantity, or 1
 * when custom quantities are off). Divider axes multiply that: every copy is
 * repeated once per rarity, divider letter and divider type — matching the
 * backend, which expands the set x rarity x letter x type cross-product into
 * one label item each.
 *
 * Pass `dividerCount = 0` when dividers are off, and for the types view (which
 * has no dividers).
 */
export function countLabelItems(
  ids: string[],
  quantities: Record<string, number>,
  useCustomQuantity: boolean,
  dividerCount: number
): number {
  const base = ids.reduce((sum, id) => sum + copiesOf(id, quantities, useCustomQuantity), 0)
  return base * Math.max(dividerCount, 1)
}

/** Each id repeated once per copy, as the PDF request lists them. */
export function expandByQuantity(
  ids: string[],
  quantities: Record<string, number>,
  useCustomQuantity: boolean
): string[] {
  return ids.flatMap(id => Array<string>(copiesOf(id, quantities, useCustomQuantity)).fill(id))
}

function copiesOf(id: string, quantities: Record<string, number>, useCustomQuantity: boolean) {
  return useCustomQuantity ? (quantities[id] ?? 1) : 1
}

/**
 * Divider labels printed per set: the rarity x letter x type cross-product,
 * with an empty axis contributing a single pass. Mirrors the backend's expansion.
 */
export function countDividersPerSet(
  letterCount: number,
  typeCount: number,
  rarityCount: number
): number {
  return Math.max(letterCount, 1) * Math.max(typeCount, 1) * Math.max(rarityCount, 1)
}
