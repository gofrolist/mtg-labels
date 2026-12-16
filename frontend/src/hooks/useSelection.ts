import { useState, useEffect, useCallback, useMemo } from 'react'
import type { AlphabetSelection, CustomTemplateDimensions, SelectionState } from '../types'
import { getStorageItem, setStorageItem, isStorageAvailable } from '../utils/localStorage'
import {
  isAlphabetSelection,
  isCustomTemplateDimensions,
  isFiniteNumber,
  isNumberRecord,
  isRecord,
  isStringArray,
} from '../utils/guards'
import { DEFAULT_TEMPLATE_ID } from '../constants/templates'
import { labelsPerPage } from '../utils/templateUtils'

const SELECTION_STORAGE_KEY = 'selection-state'

const initialState: SelectionState = {
  selectedSetIds: [],
  quantities: {},
  templateId: DEFAULT_TEMPLATE_ID,
  placeholders: 0,
  customTemplate: null,
  useCustomTemplate: false,
  useCustomQuantity: false,
  alphabet: { mode: 'off', customInput: '' },
}

/**
 * Keep only the fields of a stored selection that still have the right type, so
 * state saved by an older version (missing or reshaped fields) falls back to the
 * defaults field by field instead of crashing on e.g. `selectedSetIds.filter`.
 */
function parseStoredSelection(value: unknown): Partial<SelectionState> {
  if (!isRecord(value)) return {}
  const parsed: Partial<SelectionState> = {}
  if (isStringArray(value.selectedSetIds)) parsed.selectedSetIds = value.selectedSetIds
  if (isNumberRecord(value.quantities)) parsed.quantities = value.quantities
  if (typeof value.templateId === 'string' || value.templateId === null)
    parsed.templateId = value.templateId
  if (isFiniteNumber(value.placeholders)) parsed.placeholders = value.placeholders
  if (value.customTemplate === null || isCustomTemplateDimensions(value.customTemplate))
    parsed.customTemplate = value.customTemplate
  if (typeof value.useCustomTemplate === 'boolean')
    parsed.useCustomTemplate = value.useCustomTemplate
  if (typeof value.useCustomQuantity === 'boolean')
    parsed.useCustomQuantity = value.useCustomQuantity
  if (isAlphabetSelection(value.alphabet)) parsed.alphabet = value.alphabet
  return parsed
}

export function useSelection() {
  const [storedSelection, setSelection] = useState<SelectionState>(() => {
    if (isStorageAvailable()) {
      return { ...initialState, ...parseStoredSelection(getStorageItem(SELECTION_STORAGE_KEY)) }
    }
    return initialState
  })

  useEffect(() => {
    if (isStorageAvailable()) {
      setStorageItem(SELECTION_STORAGE_KEY, storedSelection)
    }
  }, [storedSelection])

  // Skip labels can't fill a whole page. Switching to a template with fewer
  // labels per page (or editing a custom grid) can leave the stored value too
  // high, so everything reads it capped to the current template. The stored
  // value itself is left alone: a custom grid passes through small sizes while
  // being typed ("12" columns via "1"), and clamping it then would lose it.
  const perPage = labelsPerPage(
    storedSelection.templateId,
    storedSelection.useCustomTemplate,
    storedSelection.customTemplate
  )
  const selection = useMemo(() => {
    const maxPlaceholders = Math.max(0, perPage - 1)
    return storedSelection.placeholders > maxPlaceholders
      ? { ...storedSelection, placeholders: maxPlaceholders }
      : storedSelection
  }, [storedSelection, perPage])

  const toggleSetSelection = useCallback((setId: string) => {
    setSelection(prev => {
      const isSelected = prev.selectedSetIds.includes(setId)
      return {
        ...prev,
        selectedSetIds: isSelected
          ? prev.selectedSetIds.filter(id => id !== setId)
          : [...prev.selectedSetIds, setId],
      }
    })
  }, [])

  const selectSets = useCallback((ids: string[]) => {
    setSelection(prev => {
      const existing = new Set(prev.selectedSetIds)
      for (const id of ids) existing.add(id)
      return { ...prev, selectedSetIds: [...existing] }
    })
  }, [])

  const deselectSets = useCallback((ids: string[]) => {
    setSelection(prev => {
      const toRemove = new Set(ids)
      return {
        ...prev,
        selectedSetIds: prev.selectedSetIds.filter(id => !toRemove.has(id)),
      }
    })
  }, [])

  const setQuantity = useCallback((itemId: string, quantity: number) => {
    setSelection(prev => ({
      ...prev,
      quantities: {
        ...prev.quantities,
        [itemId]: Math.max(1, Math.min(100, quantity)),
      },
    }))
  }, [])

  const setTemplate = useCallback((templateId: string | null) => {
    setSelection(prev => ({ ...prev, templateId }))
  }, [])

  const setPlaceholders = useCallback((placeholders: number) => {
    setSelection(prev => ({ ...prev, placeholders: Math.max(0, placeholders) }))
  }, [])

  const selectAllSets = useCallback((setIds: string[]) => {
    setSelection(prev => ({ ...prev, selectedSetIds: setIds }))
  }, [])

  const deselectAllSets = useCallback(() => {
    setSelection(prev => ({ ...prev, selectedSetIds: [] }))
  }, [])

  // Checked on every render of the set list against ~1000 ids: a Set keeps it
  // linear instead of scanning the selection once per listed set.
  const selectedSetIdLookup = useMemo(
    () => new Set(selection.selectedSetIds),
    [selection.selectedSetIds]
  )
  const isAllSetsSelected = useCallback(
    (setIds: string[]) => setIds.length > 0 && setIds.every(id => selectedSetIdLookup.has(id)),
    [selectedSetIdLookup]
  )

  const setCustomTemplate = useCallback((customTemplate: CustomTemplateDimensions | null) => {
    setSelection(prev => ({ ...prev, customTemplate }))
  }, [])

  const setUseCustomTemplate = useCallback((useCustomTemplate: boolean) => {
    setSelection(prev => ({ ...prev, useCustomTemplate }))
  }, [])

  const setUseCustomQuantity = useCallback((useCustomQuantity: boolean) => {
    setSelection(prev => ({ ...prev, useCustomQuantity }))
  }, [])

  const setAlphabet = useCallback((alphabet: AlphabetSelection) => {
    setSelection(prev => ({ ...prev, alphabet }))
  }, [])

  return {
    selection,
    toggleSetSelection,
    selectSets,
    deselectSets,
    setQuantity,
    setTemplate,
    setPlaceholders,
    selectAllSets,
    deselectAllSets,
    isAllSetsSelected,
    setCustomTemplate,
    setUseCustomTemplate,
    setUseCustomQuantity,
    setAlphabet,
  }
}
