import { useState, useCallback } from 'react'
import type { CustomTemplateDimensions, SavedCustomTemplate } from '../types'
import { getStorageItem, setStorageItem } from '../utils/localStorage'
import { isSavedCustomTemplate } from '../utils/guards'

const STORAGE_KEY = 'custom-templates'

export function useCustomTemplates() {
  const [templates, setTemplates] = useState<SavedCustomTemplate[]>(() => {
    const stored = getStorageItem(STORAGE_KEY)
    if (!Array.isArray(stored)) return []
    // Keep every template that still parses; one corrupt entry shouldn't cost
    // the user all their saved templates.
    return stored.filter(isSavedCustomTemplate)
  })

  const persist = (updated: SavedCustomTemplate[]) => {
    setTemplates(updated)
    setStorageItem(STORAGE_KEY, updated)
  }

  const saveTemplate = useCallback(
    (name: string, template: CustomTemplateDimensions) => {
      const newTemplate: SavedCustomTemplate = {
        id: crypto.randomUUID(),
        name,
        template,
      }
      persist([...templates, newTemplate])
      return newTemplate
    },
    [templates]
  )

  const updateTemplate = useCallback(
    (id: string, template: CustomTemplateDimensions) => {
      persist(templates.map(t => (t.id === id ? { ...t, template } : t)))
    },
    [templates]
  )

  const deleteTemplate = useCallback(
    (id: string) => {
      persist(templates.filter(t => t.id !== id))
    },
    [templates]
  )

  const loadTemplate = useCallback(
    (id: string): CustomTemplateDimensions | null => {
      const found = templates.find(t => t.id === id)
      return found?.template ?? null
    },
    [templates]
  )

  return { templates, saveTemplate, updateTemplate, deleteTemplate, loadTemplate }
}

export type CustomTemplatesApi = ReturnType<typeof useCustomTemplates>
