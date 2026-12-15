/**
 * Runtime type guards for data that crosses a trust boundary (localStorage).
 * What comes back from JSON.parse is `unknown` until one of these narrows it.
 */
import type {
  AlphabetSelection,
  CustomTemplateDimensions,
  SavedCustomTemplate,
  TemplateMeasurementUnit,
} from '../types'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/** A `Record<string, number>` such as a per-id quantity map. */
export function isNumberRecord(value: unknown): value is Record<string, number> {
  return isRecord(value) && Object.values(value).every(isFiniteNumber)
}

const UNITS: readonly TemplateMeasurementUnit[] = ['in', 'mm', 'cm']
const ALPHABET_MODES: readonly AlphabetSelection['mode'][] = ['off', 'all', 'custom']

/** Narrows `value` to one of `options` (a readonly tuple of literals). */
export function isOneOf<const T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}

type TemplateNumberField = Exclude<keyof CustomTemplateDimensions, 'unit'>

// Keyed by every numeric field of CustomTemplateDimensions: the compiler rejects
// this object if a field is added to or removed from the type and not here.
const TEMPLATE_NUMBER_FIELDS: Record<TemplateNumberField, true> = {
  pageWidth: true,
  pageHeight: true,
  marginLeft: true,
  marginTop: true,
  columns: true,
  rows: true,
  horizontalGap: true,
  verticalGap: true,
  labelWidth: true,
  labelHeight: true,
}

export function isCustomTemplateDimensions(value: unknown): value is CustomTemplateDimensions {
  return (
    isRecord(value) &&
    isOneOf(value.unit, UNITS) &&
    Object.keys(TEMPLATE_NUMBER_FIELDS).every(field => isFiniteNumber(value[field]))
  )
}

export function isSavedCustomTemplate(value: unknown): value is SavedCustomTemplate {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    isCustomTemplateDimensions(value.template)
  )
}

export function isAlphabetSelection(value: unknown): value is AlphabetSelection {
  return (
    isRecord(value) && isOneOf(value.mode, ALPHABET_MODES) && typeof value.customInput === 'string'
  )
}
