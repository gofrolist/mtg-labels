import { useState, useEffect, useCallback, useMemo } from 'react'
import type { AlphabetSelection, CustomTemplateDimensions, Rarity, SelectionState } from '../types'
import { getStorageItem, setStorageItem } from '../utils/localStorage'
import {
  isAlphabetSelection,
  isCustomTemplateDimensions,
  isFiniteNumber,
  isOneOf,
  isRecord,
  isStringArray,
} from '../utils/guards'
import { addIds, clampQuantity, parseQuantities, removeIds, toggleId } from '../utils/selection'
import { DEFAULT_TEMPLATE_ID } from '../constants/templates'
import { RARITY_IDS, sortRarities } from '../constants/rarities'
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
  rarities: [],
  cropMarks: false,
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
  if (isRecord(value.quantities)) parsed.quantities = parseQuantities(value.quantities)
  if (typeof value.templateId === 'string' || value.templateId === null)
    parsed.templateId = value.templateId
  if (isFiniteNumber(value.placeholders))
    parsed.placeholders = Math.max(0, Math.round(value.placeholders))
  if (value.customTemplate === null || isCustomTemplateDimensions(value.customTemplate))
    parsed.customTemplate = value.customTemplate
  if (typeof value.useCustomTemplate === 'boolean')
    parsed.useCustomTemplate = value.useCustomTemplate
  if (typeof value.useCustomQuantity === 'boolean')
    parsed.useCustomQuantity = value.useCustomQuantity
  if (isAlphabetSelection(value.alphabet)) parsed.alphabet = value.alphabet
  if (Array.isArray(value.rarities))
    parsed.rarities = sortRarities(value.rarities.filter(r => isOneOf(r, RARITY_IDS)))
  if (typeof value.cropMarks === 'boolean') parsed.cropMarks = value.cropMarks
  return parsed
}

export function useSelection() {
  const [storedSelection, setSelection] = useState<SelectionState>(() => ({
    ...initialState,
    ...parseStoredSelection(getStorageItem(SELECTION_STORAGE_KEY)),
  }))

  useEffect(() => {
    setStorageItem(SELECTION_STORAGE_KEY, storedSelection)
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
    setSelection(prev => ({ ...prev, selectedSetIds: toggleId(prev.selectedSetIds, setId) }))
  }, [])

  const selectSets = useCallback((ids: string[]) => {
    setSelection(prev => ({ ...prev, selectedSetIds: addIds(prev.selectedSetIds, ids) }))
  }, [])

  const deselectSets = useCallback((ids: string[]) => {
    setSelection(prev => ({ ...prev, selectedSetIds: removeIds(prev.selectedSetIds, ids) }))
  }, [])

  const setQuantity = useCallback((itemId: string, quantity: number) => {
    setSelection(prev => ({
      ...prev,
      quantities: { ...prev.quantities, [itemId]: clampQuantity(quantity) },
    }))
  }, [])

  const setTemplate = useCallback((templateId: string | null) => {
    setSelection(prev => ({ ...prev, templateId }))
  }, [])

  const setPlaceholders = useCallback((placeholders: number) => {
    setSelection(prev => ({ ...prev, placeholders: Math.max(0, Math.round(placeholders)) }))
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

  const setCropMarks = useCallback((cropMarks: boolean) => {
    setSelection(prev => ({ ...prev, cropMarks }))
  }, [])

  const setAlphabet = useCallback((alphabet: AlphabetSelection) => {
    setSelection(prev => ({ ...prev, alphabet }))
  }, [])

  const setRarities = useCallback((rarities: Rarity[]) => {
    setSelection(prev => ({ ...prev, rarities: sortRarities(rarities) }))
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
    setRarities,
    setCropMarks,
  }
}
