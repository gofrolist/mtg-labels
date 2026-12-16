import type { CustomTemplateDimensions, TemplateMeasurementUnit } from '../types'
import { LABEL_TEMPLATES } from '../constants/templates'
import { convertValue, fromPoints } from './unitConversion'
import { clampGridAxis } from './templateValidation'

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function getPresetUnit(presetId: string): TemplateMeasurementUnit {
  const t = LABEL_TEMPLATES[presetId] ?? LABEL_TEMPLATES.avery5160
  return t.page_width === 595.2 && t.page_height === 841.8 ? 'mm' : 'in'
}

export function snapPageSize(
  width: number,
  height: number,
  unit: TemplateMeasurementUnit
): { width: number; height: number } {
  if (unit === 'mm' && Math.abs(width - 210) < 0.1 && Math.abs(height - 297) < 0.1) {
    return { width: 210, height: 297 }
  }
  if (unit === 'in' && Math.abs(width - 8.5) < 0.01 && Math.abs(height - 11) < 0.01) {
    return { width: 8.5, height: 11 }
  }
  return { width: round2(width), height: round2(height) }
}

export function presetToCustom(
  presetId: string,
  unit: TemplateMeasurementUnit
): CustomTemplateDimensions {
  const t = LABEL_TEMPLATES[presetId] ?? LABEL_TEMPLATES.avery5160
  const rawW = fromPoints(t.page_width, unit)
  const rawH = fromPoints(t.page_height, unit)
  const { width: pageWidth, height: pageHeight } = snapPageSize(rawW, rawH, unit)
  return {
    pageWidth,
    pageHeight,
    unit,
    marginLeft: round2(fromPoints(t.left_margin, unit)),
    marginTop: round2(fromPoints(t.top_margin, unit)),
    columns: t.labels_per_row,
    rows: t.label_rows,
    horizontalGap: round2(fromPoints(t.horizontal_gap, unit)),
    verticalGap: round2(fromPoints(t.vertical_gap, unit)),
    labelWidth: round2(fromPoints(t.label_width, unit)),
    labelHeight: round2(fromPoints(t.label_height, unit)),
  }
}

/** Name for the header's template badge: the preset, the saved template, or "custom". */
export function templateBadgeLabel(
  templateId: string | null,
  useCustomTemplate: boolean,
  savedTemplates: readonly { id: string; name: string }[]
): string | undefined {
  if (useCustomTemplate) {
    if (!templateId?.startsWith('saved:')) return 'custom'
    const savedId = templateId.slice(6)
    return savedTemplates.find(t => t.id === savedId)?.name ?? 'custom'
  }
  return templateId ? LABEL_TEMPLATES[templateId]?.name : undefined
}

/** The labels a page holds under the active (custom or preset) template. */
export function labelsPerPage(
  templateId: string | null,
  useCustomTemplate: boolean,
  customTemplate: CustomTemplateDimensions | null
): number {
  if (useCustomTemplate && customTemplate) {
    // Clamped: a template being edited can briefly hold 0 or a huge grid.
    return clampGridAxis(customTemplate.columns) * clampGridAxis(customTemplate.rows)
  }
  const t =
    templateId && LABEL_TEMPLATES[templateId]
      ? LABEL_TEMPLATES[templateId]
      : LABEL_TEMPLATES.avery5160
  return t.labels_per_page
}

const LENGTH_FIELDS = [
  'pageWidth',
  'pageHeight',
  'marginLeft',
  'marginTop',
  'horizontalGap',
  'verticalGap',
  'labelWidth',
  'labelHeight',
] as const

/** The same template measured in another unit, each length rounded to 2 places. */
export function convertTemplateUnit(
  template: CustomTemplateDimensions,
  unit: TemplateMeasurementUnit
): CustomTemplateDimensions {
  const converted = { ...template, unit }
  for (const field of LENGTH_FIELDS) {
    converted[field] = round2(convertValue(template[field], template.unit, unit))
  }
  return converted
}
