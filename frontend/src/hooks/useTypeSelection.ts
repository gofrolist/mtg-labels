import { useState, useEffect, useCallback } from 'react'
import { getStorageItem, setStorageItem, isStorageAvailable } from '../utils/localStorage'
import { isRecord, isStringArray } from '../utils/guards'
import { addIds, clampQuantity, parseQuantities, removeIds, toggleId } from '../utils/selection'

export const TYPE_SELECTION_STORAGE_KEY = 'type-selection-state'

/**
 * Card types picked in the Types tab, as "color:type" ids. Kept separate from
 * the set selection but persisted the same way, so both survive a reload — the
 * Matrix tab crosses the two and would otherwise lose an axis on refresh.
 */
export interface TypeSelectionState {
  selectedTypeIds: string[]
  quantities: Record<string, number> // Map of type ID to quantity (1-100)
}

const initialState: TypeSelectionState = {
  selectedTypeIds: [],
  quantities: {},
}

/**
 * Parses a stored selection field by field. A bad id list starts the selection
 * empty; a bad quantity drops only that entry (see `parseQuantities`).
 */
function parseStored(value: unknown): TypeSelectionState | null {
  if (!isRecord(value) || !isStringArray(value.selectedTypeIds)) return null
  return { selectedTypeIds: value.selectedTypeIds, quantities: parseQuantities(value.quantities) }
}

export function useTypeSelection() {
  const [typeSelection, setTypeSelection] = useState<TypeSelectionState>(() => {
    if (!isStorageAvailable()) return initialState
    const saved = getStorageItem(TYPE_SELECTION_STORAGE_KEY)
    if (saved === null) return initialState
    const parsed = parseStored(saved)
    if (parsed === null) {
      console.warn('Invalid type selection in localStorage; starting empty')
      return initialState
    }
    return parsed
  })

  useEffect(() => {
    if (isStorageAvailable()) {
      setStorageItem(TYPE_SELECTION_STORAGE_KEY, typeSelection)
    }
  }, [typeSelection])

  const toggleTypeSelection = useCallback((typeId: string) => {
    setTypeSelection(prev => ({ ...prev, selectedTypeIds: toggleId(prev.selectedTypeIds, typeId) }))
  }, [])

  const selectTypes = useCallback((typeIds: string[]) => {
    setTypeSelection(prev => ({ ...prev, selectedTypeIds: addIds(prev.selectedTypeIds, typeIds) }))
  }, [])

  const deselectTypes = useCallback((typeIds: string[]) => {
    setTypeSelection(prev => ({
      ...prev,
      selectedTypeIds: removeIds(prev.selectedTypeIds, typeIds),
    }))
  }, [])

  const selectAllTypes = useCallback((typeIds: string[]) => {
    setTypeSelection(prev => ({ ...prev, selectedTypeIds: typeIds }))
  }, [])

  const deselectAllTypes = useCallback(() => {
    setTypeSelection(prev => ({ ...prev, selectedTypeIds: [] }))
  }, [])

  const setTypeQuantity = useCallback((typeId: string, quantity: number) => {
    setTypeSelection(prev => ({
      ...prev,
      quantities: {
        ...prev.quantities,
        [typeId]: clampQuantity(quantity),
      },
    }))
  }, [])

  return {
    typeSelection,
    toggleTypeSelection,
    selectTypes,
    deselectTypes,
    selectAllTypes,
    deselectAllTypes,
    setTypeQuantity,
  }
}
