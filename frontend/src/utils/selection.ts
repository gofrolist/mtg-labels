import type { MTGSet } from '../types'
import { isFiniteNumber, isRecord } from './guards'

/** Copies of a label one selected set or type can ask for. */
export const MIN_QUANTITY = 1
export const MAX_QUANTITY = 100

/** A quantity as stored and sent: a whole number from 1 to 100. */
export function clampQuantity(quantity: number): number {
  return Math.max(MIN_QUANTITY, Math.min(MAX_QUANTITY, Math.round(quantity)))
}

/**
 * Stored quantities, each clamped. An entry that isn't a finite number is
 * dropped (it falls back to the default of 1): a string would otherwise turn
 * label totals into string concatenation.
 */
export function parseQuantities(value: unknown): Record<string, number> {
  const quantities: Record<string, number> = {}
  if (!isRecord(value)) return quantities
  for (const [id, quantity] of Object.entries(value)) {
    if (isFiniteNumber(quantity)) quantities[id] = clampQuantity(quantity)
  }
  return quantities
}

/** `ids` with `id` removed if present, else appended. */
export function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter(other => other !== id) : [...ids, id]
}

/** `ids` followed by those of `added` not already in it. */
export function addIds(ids: string[], added: string[]): string[] {
  return [...new Set([...ids, ...added])]
}

/** `ids` without any of `removed`. */
export function removeIds(ids: string[], removed: string[]): string[] {
  const toRemove = new Set(removed)
  return ids.filter(id => !toRemove.has(id))
}

/** The ids of `sets`. */
export function setIds(sets: MTGSet[]): string[] {
  return sets.map(set => set.id)
}

/**
 * The selected ids that are in `sets`, in the order of `sets`: a stored selection can outlive a set Scryfall
 * dropped. All of them while `sets` is empty, as it hasn't loaded then.
 */
export function knownSetIds(selectedIds: string[], sets: MTGSet[]): string[] {
  if (sets.length === 0) return selectedIds
  const selected = new Set(selectedIds)
  // A Set, as `sets` may list one twice: its first place counts.
  return [...new Set(setIds(sets))].filter(id => selected.has(id))
}
