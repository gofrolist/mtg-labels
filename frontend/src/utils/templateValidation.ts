import type { CustomTemplateDimensions, TemplateMeasurementUnit } from '../types'
import {
  MAX_LABELS_PER_AXIS,
  MAX_TEMPLATE_DIMENSION_PT,
  MIN_LABEL_HEIGHT_PT,
} from '../constants/limits'
import { fromPoints, toPoints } from './unitConversion'

const LENGTHS: { key: keyof CustomTemplateDimensions; label: string; mayBeZero: boolean }[] = [
  { key: 'pageWidth', label: 'Page width', mayBeZero: false },
  { key: 'pageHeight', label: 'Page height', mayBeZero: false },
  { key: 'labelWidth', label: 'Label width', mayBeZero: false },
  { key: 'labelHeight', label: 'Label height', mayBeZero: false },
  { key: 'marginLeft', label: 'Left margin', mayBeZero: true },
  { key: 'marginTop', label: 'Top margin', mayBeZero: true },
  { key: 'horizontalGap', label: 'Horizontal gap', mayBeZero: true },
  { key: 'verticalGap', label: 'Vertical gap', mayBeZero: true },
]

/**
 * Why the backend would reject this custom template, or null if it is valid.
 * Mirrors `parse_custom_template` in backend `src/api/form_parsing.py`.
 */
export function customTemplateError(template: CustomTemplateDimensions): string | null {
  for (const [value, label] of [
    [template.columns, 'Columns'],
    [template.rows, 'Rows'],
  ] as const) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_LABELS_PER_AXIS) {
      return `${label} must be a whole number from 1 to ${MAX_LABELS_PER_AXIS}.`
    }
  }
  for (const { key, label, mayBeZero } of LENGTHS) {
    const value = template[key] as number
    if (!Number.isFinite(value) || value < 0 || (value === 0 && !mayBeZero)) {
      return `${label} must be ${mayBeZero ? 'zero or more' : 'greater than zero'}.`
    }
    if (toPoints(value, template.unit) > MAX_TEMPLATE_DIMENSION_PT) {
      return `${label} is too large.`
    }
  }
  return null
}

/** Grid size clamped to what can be rendered, for counts and previews of a template being edited. */
export function clampGridAxis(n: number): number {
  if (!Number.isFinite(n)) return 1
  return Math.min(Math.max(Math.floor(n), 1), MAX_LABELS_PER_AXIS)
}

/**
 * A minimum label height (`MIN_LABEL_HEIGHT_PT`, Classic's, unless given) in `unit`, rounded up
 * to two decimals so entering it is enough.
 */
export function minLabelHeight(
  unit: TemplateMeasurementUnit,
  points = MIN_LABEL_HEIGHT_PT
): number {
  // Floating-point error must not push an exact value up a step (43.2 pt is 0.6 in, not 0.61).
  return Math.ceil(fromPoints(points, unit) * 100 - 1e-9) / 100
}

/** Whether this template's labels are too short for their content to fit. */
export function isLabelTooShort(template: CustomTemplateDimensions): boolean {
  return template.labelHeight < minLabelHeight(template.unit)
}
