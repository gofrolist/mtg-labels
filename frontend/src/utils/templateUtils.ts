import type { CustomTemplateDimensions, TemplateMeasurementUnit } from '../types'
import { LABEL_TEMPLATES, PAGE_SIZES, presetTemplate } from '../constants/templates'
import type { LabelGeometry } from '../types/labelLayout'
import { convertValue, customTemplateToBackendFormat, fromPoints } from './unitConversion'
import { clampGridAxis } from './templateValidation'

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * The `PAGE_SIZES` key of the standard sheet within `tolerance` of this page
 * (in `unit`, which must be that sheet's own unit), or null for any other size.
 */
export function pageSizeKey(
  width: number,
  height: number,
  unit: TemplateMeasurementUnit,
  tolerance: number
): string | null {
  for (const [key, size] of Object.entries(PAGE_SIZES)) {
    if (
      size.unit === unit &&
      Math.abs(width - size.width) < tolerance &&
      Math.abs(height - size.height) < tolerance
    ) {
      return key
    }
  }
  return null
}

/** The unit a preset is edited in: mm for an A4 sheet, inches otherwise. */
export function getPresetUnit(presetId: string): TemplateMeasurementUnit {
  const t = presetTemplate(presetId)
  const a4 = pageSizeKey(fromPoints(t.page_width, 'mm'), fromPoints(t.page_height, 'mm'), 'mm', 0.1)
  return a4 ? 'mm' : 'in'
}

/** A page size in `unit`, snapped to the exact standard sheet when it's one, else rounded. */
export function snapPageSize(
  width: number,
  height: number,
  unit: TemplateMeasurementUnit
): { width: number; height: number } {
  const key = pageSizeKey(width, height, unit, unit === 'mm' ? 0.1 : 0.01)
  if (key) return { width: PAGE_SIZES[key].width, height: PAGE_SIZES[key].height }
  return { width: round2(width), height: round2(height) }
}

export function presetToCustom(
  presetId: string,
  unit: TemplateMeasurementUnit
): CustomTemplateDimensions {
  const t = presetTemplate(presetId)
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
    ...(t.card_dividers && { cardDividers: true }),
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
  return presetTemplate(templateId).labels_per_page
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

/** Whether this template choice prints card-sized dividers. */
export function isCardSheet(
  templateId: string | null,
  useCustomTemplate: boolean,
  customTemplate: CustomTemplateDimensions | null
): boolean {
  return useCustomTemplate && customTemplate
    ? (customTemplate.cardDividers ?? false)
    : (presetTemplate(templateId).card_dividers ?? false)
}

/** The label size and inner margins (points) the PDF uses for this template choice. */
export function labelGeometry(
  templateId: string | null,
  useCustomTemplate: boolean,
  customTemplate: CustomTemplateDimensions | null
): LabelGeometry {
  const t =
    useCustomTemplate && customTemplate
      ? customTemplateToBackendFormat(customTemplate)
      : presetTemplate(templateId)
  return {
    label_width: t.label_width,
    label_height: t.label_height,
    label_margin_x: t.label_margin_x,
    label_margin_y: t.label_margin_y,
    card_dividers: isCardSheet(templateId, useCustomTemplate, customTemplate),
  }
}
