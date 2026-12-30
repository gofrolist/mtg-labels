import { useState } from 'react'
import type { CustomTemplateDimensions, TemplateMeasurementUnit } from '../types'
import { DEFAULT_TEMPLATE_ID, PAGE_SIZES, presetTemplate } from '../constants/templates'
import { convertTemplateUnit, getPresetUnit, presetToCustom } from '../utils/templateUtils'
import type { CustomTemplatesApi } from './useCustomTemplates'

export interface TemplateEditorOptions {
  customTemplate: CustomTemplateDimensions | null
  templateId: string | null
  cropMarks: boolean
  customTemplatesApi: CustomTemplatesApi
  onCustomTemplateChange: (template: CustomTemplateDimensions | null) => void
  onUseCustomTemplateChange: (value: boolean) => void
  onTemplateChange: (templateId: string | null) => void
  onCropMarksChange: (value: boolean) => void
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
  cropMarks,
  customTemplatesApi,
  onCustomTemplateChange,
  onUseCustomTemplateChange,
  onTemplateChange,
  onCropMarksChange,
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

  const isSavedTemplateSelected = templateId?.startsWith('saved:') ?? false
  const selectedSavedId = isSavedTemplateSelected ? templateId!.slice(6) : null

  /** The crop marks a saved template was saved with; an older one has none and changes nothing. */
  const restoreCropMarks = (savedId: string) => {
    const saved = loadTemplate(savedId)?.cropMarks
    if (typeof saved === 'boolean') onCropMarksChange(saved)
  }

  const handleToggle = (checked: boolean) => {
    if (checked && !customTemplate) {
      onCustomTemplateChange(presetToCustom(effectivePresetId, getPresetUnit(effectivePresetId)))
    }
    onUseCustomTemplateChange(checked)
    // Off an edited or saved template, the sheet becomes the default preset: match its crop marks.
    const preset = presetTemplate(templateId)
    if (!checked && preset.id !== templateId) onCropMarksChange(preset.crop_marks ?? false)
    if (checked && selectedSavedId) restoreCropMarks(selectedSavedId)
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
    // On for a sheet cut by hand, off for a pre-cut one: they would print on its labels.
    onCropMarksChange(presetTemplate(presetId).crop_marks ?? false)
  }

  const handleSave = () => {
    const name = saveName.trim()
    if (!name) return
    const existing = savedTemplates.find(t => t.name.toLowerCase() === name.toLowerCase())
    if (existing) {
      setConfirmOverwrite({ id: existing.id, name: existing.name })
      return
    }
    const saved = saveTemplate(name, template, cropMarks)
    onTemplateChange('saved:' + saved.id)
    setSaveName('')
  }

  const handleConfirmOverwrite = () => {
    if (!confirmOverwrite) return
    updateTemplate(confirmOverwrite.id, template, cropMarks)
    onTemplateChange('saved:' + confirmOverwrite.id)
    setSaveName('')
    setConfirmOverwrite(null)
  }

  const handleLoadSaved = (id: string) => {
    const loaded = loadTemplate(id)
    if (loaded) {
      onCustomTemplateChange(loaded.template)
      onUseCustomTemplateChange(true)
      onTemplateChange('saved:' + id)
      restoreCropMarks(id)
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
        handlePresetLoad(DEFAULT_TEMPLATE_ID)
      }
    } else {
      setConfirmingDeleteId(id)
    }
  }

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
