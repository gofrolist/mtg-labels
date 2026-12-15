import { useState } from 'react'
import type { CustomTemplateDimensions, TemplateMeasurementUnit } from '../types'
import { DEFAULT_TEMPLATE_ID } from '../constants/templates'
import { convertTemplateUnit, getPresetUnit, presetToCustom } from '../utils/templateUtils'
import type { CustomTemplatesApi } from './useCustomTemplates'

export const PAGE_SIZES: Record<
  string,
  { width: number; height: number; unit: TemplateMeasurementUnit; label: string }
> = {
  letter: { width: 8.5, height: 11, unit: 'in', label: 'Letter (8.5" x 11")' },
  a4: { width: 210, height: 297, unit: 'mm', label: 'A4 (210 x 297 mm)' },
}

export interface TemplateEditorOptions {
  customTemplate: CustomTemplateDimensions | null
  templateId: string | null
  customTemplatesApi: CustomTemplatesApi
  onCustomTemplateChange: (template: CustomTemplateDimensions | null) => void
  onUseCustomTemplateChange: (value: boolean) => void
  onTemplateChange: (templateId: string | null) => void
}

/**
 * The template panel's editing logic: the template being edited (the custom one,
 * or the selected preset's dimensions), edits that switch to a custom template,
 * unit and page-size changes, and saving, overwriting, loading and deleting
 * saved templates (with their confirm steps).
 */
export function useTemplateEditor({
  customTemplate,
  templateId,
  customTemplatesApi,
  onCustomTemplateChange,
  onUseCustomTemplateChange,
  onTemplateChange,
}: TemplateEditorOptions) {
  const [saveName, setSaveName] = useState('')
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null)
  const [confirmOverwrite, setConfirmOverwrite] = useState<{ id: string; name: string } | null>(
    null
  )
  const {
    templates: savedTemplates,
    saveTemplate,
    updateTemplate,
    deleteTemplate,
    loadTemplate,
  } = customTemplatesApi

  const effectivePresetId = templateId ?? DEFAULT_TEMPLATE_ID
  const template =
    customTemplate ?? presetToCustom(effectivePresetId, getPresetUnit(effectivePresetId))

  const handleToggle = (checked: boolean) => {
    if (checked && !customTemplate) {
      onCustomTemplateChange(presetToCustom(effectivePresetId, getPresetUnit(effectivePresetId)))
    }
    onUseCustomTemplateChange(checked)
  }

  const update = (partial: Partial<CustomTemplateDimensions>) => {
    onCustomTemplateChange({ ...template, ...partial })
    onUseCustomTemplateChange(true)
    onTemplateChange(null)
  }

  const handleUnitChange = (newUnit: TemplateMeasurementUnit) => {
    if (template.unit === newUnit) return
    onCustomTemplateChange(convertTemplateUnit(template, newUnit))
    onUseCustomTemplateChange(true)
    onTemplateChange(null)
  }

  const handlePageSize = (key: string) => {
    const size = PAGE_SIZES[key]
    if (!size) return
    if (size.unit !== template.unit) {
      onCustomTemplateChange({
        ...convertTemplateUnit(template, size.unit),
        pageWidth: size.width,
        pageHeight: size.height,
      })
      onUseCustomTemplateChange(true)
      onTemplateChange(null)
    } else {
      update({ pageWidth: size.width, pageHeight: size.height })
    }
  }

  const handlePresetLoad = (presetId: string) => {
    onCustomTemplateChange(null)
    onUseCustomTemplateChange(false)
    onTemplateChange(presetId)
  }

  const handleSave = () => {
    const name = saveName.trim()
    if (!name) return
    const existing = savedTemplates.find(t => t.name.toLowerCase() === name.toLowerCase())
    if (existing) {
      setConfirmOverwrite({ id: existing.id, name: existing.name })
      return
    }
    const saved = saveTemplate(name, template)
    onTemplateChange('saved:' + saved.id)
    setSaveName('')
  }

  const handleConfirmOverwrite = () => {
    if (!confirmOverwrite) return
    updateTemplate(confirmOverwrite.id, template)
    onTemplateChange('saved:' + confirmOverwrite.id)
    setSaveName('')
    setConfirmOverwrite(null)
  }

  const handleLoadSaved = (id: string) => {
    const loaded = loadTemplate(id)
    if (loaded) {
      onCustomTemplateChange(loaded)
      onUseCustomTemplateChange(true)
      onTemplateChange('saved:' + id)
    }
  }

  const handleTemplateSelect = (value: string) => {
    if (!value) return
    if (value.startsWith('saved:')) {
      handleLoadSaved(value.slice(6))
    } else {
      handlePresetLoad(value)
    }
  }

  const handleDeleteSaved = (id: string) => {
    if (confirmingDeleteId === id) {
      deleteTemplate(id)
      setConfirmingDeleteId(null)
      if (templateId === 'saved:' + id) {
        onCustomTemplateChange(null)
        onUseCustomTemplateChange(false)
        onTemplateChange(DEFAULT_TEMPLATE_ID)
      }
    } else {
      setConfirmingDeleteId(id)
    }
  }

  const isSavedTemplateSelected = templateId?.startsWith('saved:') ?? false
  const selectedSavedId = isSavedTemplateSelected ? templateId!.slice(6) : null

  return {
    template,
    savedTemplates,
    setConfirmingDeleteId,
    setConfirmOverwrite,
    saveName,
    setSaveName,
    confirmingDeleteId,
    confirmOverwrite,
    selectedSavedId,
    handleToggle,
    update,
    handleUnitChange,
    handlePageSize,
    handleSave,
    handleConfirmOverwrite,
    handleTemplateSelect,
    handleDeleteSaved,
  }
}
