import { useState, useCallback, useEffect } from 'react'
import type { CustomTemplateDimensions, SavedCustomTemplate } from '../types'
import { getStorageItem, setStorageItem, STORAGE_PREFIX } from '../utils/localStorage'
import { isSavedCustomTemplate } from '../utils/guards'

const STORAGE_KEY = 'custom-templates'

function readTemplates(): SavedCustomTemplate[] {
  const stored = getStorageItem(STORAGE_KEY)
  if (!Array.isArray(stored)) return []
  // Keep every template that still parses; one corrupt entry shouldn't cost
  // the user all their saved templates.
  return stored.filter(isSavedCustomTemplate)
}

/**
 * Saved templates live in localStorage, which every open tab shares. Each change
 * starts from what storage holds now rather than from this tab's copy, so saving
 * in one tab can't delete a template another tab saved meanwhile, and the list
 * follows changes made in other tabs (the `storage` event).
 */
export function useCustomTemplates() {
  const [templates, setTemplates] = useState<SavedCustomTemplate[]>(readTemplates)

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // key is null when another tab clears all of localStorage.
      if (event.key === null || event.key === `${STORAGE_PREFIX}${STORAGE_KEY}`) {
        setTemplates(readTemplates())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const change = useCallback((apply: (current: SavedCustomTemplate[]) => SavedCustomTemplate[]) => {
    const updated = apply(readTemplates())
    setStorageItem(STORAGE_KEY, updated)
    setTemplates(updated)
  }, [])

  const saveTemplate = useCallback(
    (name: string, template: CustomTemplateDimensions, cropMarks: boolean) => {
      const newTemplate: SavedCustomTemplate = {
        id: crypto.randomUUID(),
        name,
        template,
        cropMarks,
      }
      change(current => [...current, newTemplate])
      return newTemplate
    },
    [change]
  )

  const updateTemplate = useCallback(
    (id: string, template: CustomTemplateDimensions, cropMarks: boolean) => {
      change(current => current.map(t => (t.id === id ? { ...t, template, cropMarks } : t)))
    },
    [change]
  )

  const deleteTemplate = useCallback(
    (id: string) => {
      change(current => current.filter(t => t.id !== id))
    },
    [change]
  )

  const loadTemplate = useCallback(
    (id: string): SavedCustomTemplate | null => templates.find(t => t.id === id) ?? null,
    [templates]
  )

  return { templates, saveTemplate, updateTemplate, deleteTemplate, loadTemplate }
}

export type CustomTemplatesApi = ReturnType<typeof useCustomTemplates>
