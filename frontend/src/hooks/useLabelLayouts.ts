import { useCallback, useEffect, useState } from 'react'
import { CLASSIC_ID, type LabelLayout } from '../types/labelLayout'
import { getStorageItem, setStorageItem, STORAGE_PREFIX } from '../utils/localStorage'
import { isRecord } from '../utils/guards'
import { parseLayoutJson, validateLayout, type LayoutResult } from '../utils/layoutValidation'

const STORAGE_KEY = 'label-layouts'

interface StoredLayouts {
  selectedId: string
  layouts: LabelLayout[]
}

function readStored(): StoredLayouts {
  const stored = getStorageItem(STORAGE_KEY)
  const layouts: LabelLayout[] = []
  if (isRecord(stored) && Array.isArray(stored.layouts)) {
    // Keep every layout that still validates; one bad entry shouldn't cost the rest.
    for (const entry of stored.layouts) {
      const result = validateLayout(entry)
      if (!result.ok || result.layout.id === CLASSIC_ID) continue
      if (!layouts.some(l => l.id === result.layout.id)) layouts.push(result.layout)
    }
  }
  const selected = isRecord(stored) ? stored.selectedId : null
  const selectedId =
    typeof selected === 'string' && layouts.some(l => l.id === selected) ? selected : CLASSIC_ID
  return { selectedId, layouts }
}

/**
 * Saved label layouts and the one in use, in localStorage (shared by every tab).
 * Like useCustomTemplates, each change starts from what storage holds now, and the
 * state follows other tabs through the `storage` event. Classic is not stored: it is
 * built per template, and `selectedLayout` is null while it is in use.
 */
export function useLabelLayouts() {
  const [state, setState] = useState<StoredLayouts>(readStored)

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === `${STORAGE_PREFIX}${STORAGE_KEY}`) {
        setState(readStored())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const change = useCallback((apply: (current: StoredLayouts) => StoredLayouts) => {
    const next = apply(readStored())
    setStorageItem(STORAGE_KEY, next)
    setState(next)
  }, [])

  const select = useCallback(
    (id: string) =>
      change(current => ({
        ...current,
        selectedId: current.layouts.some(l => l.id === id) ? id : CLASSIC_ID,
      })),
    [change]
  )

  const saveLayout = useCallback(
    (layout: LabelLayout) => {
      // `classic` is the built-in layout's id; a saved layout must not shadow it.
      if (layout.id === CLASSIC_ID) return
      change(current => ({
        ...current,
        layouts: current.layouts.some(l => l.id === layout.id)
          ? current.layouts.map(l => (l.id === layout.id ? layout : l))
          : [...current.layouts, layout],
      }))
    },
    [change]
  )

  const importLayout = useCallback(
    (json: string): LayoutResult => {
      const result = parseLayoutJson(json)
      if (!result.ok) return result
      // A fresh id: importing the same file twice gives two layouts, never a clash.
      const layout = { ...result.layout, id: crypto.randomUUID() }
      change(current => ({ selectedId: layout.id, layouts: [...current.layouts, layout] }))
      return { ok: true, layout }
    },
    [change]
  )

  const deleteLayout = useCallback(
    (id: string) =>
      change(current => ({
        selectedId: current.selectedId === id ? CLASSIC_ID : current.selectedId,
        layouts: current.layouts.filter(l => l.id !== id),
      })),
    [change]
  )

  const selectedLayout = state.layouts.find(l => l.id === state.selectedId) ?? null
  return {
    layouts: state.layouts,
    selectedId: selectedLayout ? selectedLayout.id : CLASSIC_ID,
    selectedLayout,
    select,
    saveLayout,
    importLayout,
    deleteLayout,
  }
}

export type LabelLayoutsApi = ReturnType<typeof useLabelLayouts>
