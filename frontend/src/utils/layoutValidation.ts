import {
  ALIGNS,
  FONT_IDS,
  ICON_FIELD_IDS,
  OVERFLOWS,
  PINS_X,
  PINS_Y,
  VALIGNS,
  type Block,
  type Condition,
  type IconBlock,
  type LabelLayout,
  type TextBlock,
} from '../types/labelLayout'
import { isIconField, isTextField, parseTemplate } from './layoutEngine/template'
import { guessPins } from './layoutEngine/pins'
import { LABEL_TEMPLATES } from '../constants/templates'
import { CUSTOM_LABEL_MARGIN_PT } from '../constants/limits'
import { isRecord } from './guards'

export const MAX_LAYOUT_JSON_LENGTH = 64_000

// The largest layout text read: a valid layout is at most 64,000 compact characters, up to 4 bytes
// each in UTF-8. Pretty-printed files are longer than that, so the cap on the text is generous;
// the compact size is checked once it is parsed.
export const MAX_IMPORT_BYTES = 4 * MAX_LAYOUT_JSON_LENGTH
export const MAX_TEMPLATE_LENGTH = 200
export const MAX_NAME_LENGTH = 64

/** The backend model's bounds (checked against its JSON schema by layoutSchemaContract.test.ts). */
export const LAYOUT_BOUNDS = {
  layoutIdLength: 64,
  layoutNameLength: 80,
  blockIdLength: 40,
  blocks: { min: 1, max: 40 },
  fallbacks: 5,
  conditions: 4,
  gap: { min: 0, max: 20 },
  size: { min: 4, max: 72 },
  lineHeight: { min: 1, max: 3 },
  /** A layout's label, and so every block on it, is at most this many points across. */
  labelSize: 5000,
} as const

/**
 * The label a version 1 layout (geometry in fractions of the label) is taken to be drawn on:
 * Avery 5160, the default template. Its blocks get pins guessed from where they sit.
 */
export const V1_LABEL = { width: 189, height: 72, marginX: 7.2, marginY: 8 } as const

/** What an absent optional property means, as in the backend model. */
export const LAYOUT_DEFAULTS = {
  gap: 5,
  minSize: 4,
  lineHeight: 1.2,
  overflow: 'shrink',
  uppercase: false,
  avoid: true,
  align: 'left',
  valign: 'top',
  pinX: 'left',
  pinY: 'top',
  locked: false,
} as const

const EDGE_TOLERANCE = 1e-6

export type LayoutResult = { ok: true; layout: LabelLayout } | { ok: false; error: string }

class Invalid extends Error {}

function fail(message: string): never {
  throw new Invalid(message)
}

const length = (text: string) => Array.from(text).length

/** User text safe to show: control characters replaced, cut to `limit` code points. */
function clip(text: string, limit = MAX_NAME_LENGTH): string {
  // eslint-disable-next-line no-control-regex
  const chars = Array.from(text.replace(/[\u0000-\u001f\u007f-\u009f]/g, '?'))
  return chars.length <= limit ? chars.join('') : chars.slice(0, limit - 3).join('') + '...'
}

function onlyKeys(record: Record<string, unknown>, allowed: readonly string[], prefix: string) {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) fail(`${prefix}nknown property ${clip(key)}`)
  }
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function text(value: unknown, min: number, max: number, message: string): string {
  // A lone surrogate can't be encoded as UTF-8: the backend refuses it.
  if (typeof value !== 'string' || length(value) < min || length(value) > max) fail(message)
  if (/\p{Cs}/u.test(value)) fail(message)
  return value
}

function bool(value: unknown, fallback: boolean, key: string): boolean {
  if (value === undefined) return fallback
  if (typeof value !== 'boolean') fail(`${key} must be true or false`)
  return value
}

function choice<T extends string>(
  value: unknown,
  options: readonly T[],
  fallback: T,
  message: string
): T {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !(options as readonly string[]).includes(value)) fail(message)
  return value as T
}

function template(value: string, prefix = ''): void {
  try {
    parseTemplate(value)
  } catch (error) {
    fail(`${prefix}${error instanceof Error ? error.message : String(error)}`)
  }
}

const BASE_KEYS = ['id', 'type', 'x', 'y', 'w', 'h', 'align', 'valign', 'showWhen', 'locked']
const PIN_KEYS = ['pinX', 'pinY']
const TEXT_KEYS = [
  ...BASE_KEYS,
  'text',
  'fallbacks',
  'font',
  'size',
  'minSize',
  'uppercase',
  'overflow',
  'lineHeight',
  'avoid',
]
const ICON_KEYS = [...BASE_KEYS, 'source']

function conditions(value: unknown): Condition[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > LAYOUT_BOUNDS.conditions) {
    fail(`showWhen must be a list of at most ${LAYOUT_BOUNDS.conditions} conditions`)
  }
  return value.map(entry => {
    if (!isRecord(entry) || typeof entry.field !== 'string' || typeof entry.present !== 'boolean') {
      fail('each showWhen condition needs a field and present: true or false')
    }
    onlyKeys(entry, ['field', 'present'], 'showWhen condition: u')
    const { field, present } = entry
    if (!isTextField(field) && !isIconField(field)) fail(`unknown field ${clip(field)} in showWhen`)
    return { field, present }
  })
}

/**
 * One block. `label` is the layout's label in points; null for a version 1 layout, whose
 * geometry is in fractions of the label and which has no pins.
 */
function block(value: unknown, label: { width: number; height: number } | null): Block {
  if (!isRecord(value)) fail('not a block')
  if (value.type !== 'text' && value.type !== 'icon') fail("type must be 'text' or 'icon'")
  const keys = value.type === 'text' ? TEXT_KEYS : ICON_KEYS
  onlyKeys(value, label ? [...keys, ...PIN_KEYS] : keys, 'u')
  const id = text(
    value.id,
    1,
    LAYOUT_BOUNDS.blockIdLength,
    `id must be 1 to ${LAYOUT_BOUNDS.blockIdLength} characters`
  )
  const most = label ? LAYOUT_BOUNDS.labelSize : 1
  const [x, y] = (['x', 'y'] as const).map(key => {
    const v = value[key]
    if (!isNumber(v) || v < 0 || v >= most) fail(`${key} must be at least 0 and less than ${most}`)
    return v
  })
  const [w, h] = (['w', 'h'] as const).map(key => {
    const v = value[key]
    if (!isNumber(v) || v <= 0 || v > most) fail(`${key} must be more than 0 and at most ${most}`)
    return v
  })
  const { width, height } = label ?? { width: 1, height: 1 }
  if (x + w > width * (1 + EDGE_TOLERANCE) || y + h > height * (1 + EDGE_TOLERANCE)) {
    fail('runs off the label')
  }
  // A version 1 block is moved onto V1_LABEL, its pins guessed from where it sits there.
  const scale = label ? null : V1_LABEL
  const box = scale
    ? { x: x * scale.width, y: y * scale.height, w: w * scale.width, h: h * scale.height }
    : { x, y, w, h }
  const guessed = scale ? guessPins(box, scale.width, scale.height) : null
  const base = {
    id,
    ...box,
    pinX:
      guessed?.pinX ??
      choice(
        value.pinX,
        PINS_X,
        LAYOUT_DEFAULTS.pinX,
        'pinX must be left, center, right or stretch'
      ),
    pinY:
      guessed?.pinY ??
      choice(
        value.pinY,
        PINS_Y,
        LAYOUT_DEFAULTS.pinY,
        'pinY must be top, middle, bottom or stretch'
      ),
    align: choice(
      value.align,
      ALIGNS,
      LAYOUT_DEFAULTS.align,
      'align must be left, center or right'
    ),
    valign: choice(
      value.valign,
      VALIGNS,
      LAYOUT_DEFAULTS.valign,
      'valign must be top, middle or bottom'
    ),
    showWhen: conditions(value.showWhen),
    locked: bool(value.locked, LAYOUT_DEFAULTS.locked, 'locked'),
  }
  if (value.type === 'icon') {
    if (typeof value.source !== 'string' || !isIconField(value.source)) {
      fail(`source must be one of ${ICON_FIELD_IDS.join(', ')}`)
    }
    return { ...base, type: 'icon', source: value.source } satisfies IconBlock
  }
  const body = text(
    value.text,
    1,
    MAX_TEMPLATE_LENGTH,
    `text must be 1 to ${MAX_TEMPLATE_LENGTH} characters`
  )
  template(body)
  // `=== undefined`, not `??`: the backend rejects an explicit null.
  const fallbacks = value.fallbacks === undefined ? [] : value.fallbacks
  if (!Array.isArray(fallbacks) || fallbacks.length > LAYOUT_BOUNDS.fallbacks) {
    fail(`fallbacks must be a list of at most ${LAYOUT_BOUNDS.fallbacks} templates`)
  }
  fallbacks.forEach((fallback: unknown, i) => {
    text(
      fallback,
      1,
      MAX_TEMPLATE_LENGTH,
      `fallback ${i + 1} must be 1 to ${MAX_TEMPLATE_LENGTH} characters`
    )
    template(fallback as string, `fallback ${i + 1}: `)
  })
  if (typeof value.font !== 'string') fail('font must be a string')
  if (!(FONT_IDS as readonly string[]).includes(value.font))
    fail(`Unknown font ${clip(value.font)}`)
  const { min: sizeMin, max: sizeMax } = LAYOUT_BOUNDS.size
  const size = value.size
  if (!isNumber(size) || size < sizeMin || size > sizeMax)
    fail(`size must be from ${sizeMin} to ${sizeMax} pt`)
  const minSize = value.minSize === undefined ? LAYOUT_DEFAULTS.minSize : value.minSize
  if (!isNumber(minSize) || minSize < sizeMin || minSize > sizeMax)
    fail(`minSize must be from ${sizeMin} to ${sizeMax} pt`)
  if (minSize > size) fail('minSize must not exceed size')
  const { min: lineMin, max: lineMax } = LAYOUT_BOUNDS.lineHeight
  const lineHeight = value.lineHeight === undefined ? LAYOUT_DEFAULTS.lineHeight : value.lineHeight
  if (!isNumber(lineHeight) || lineHeight < lineMin || lineHeight > lineMax)
    fail(`lineHeight must be from ${lineMin} to ${lineMax}`)
  return {
    ...base,
    type: 'text',
    text: body,
    fallbacks: fallbacks as string[],
    font: value.font as TextBlock['font'],
    size,
    minSize,
    uppercase: bool(value.uppercase, LAYOUT_DEFAULTS.uppercase, 'uppercase'),
    overflow: choice(
      value.overflow,
      OVERFLOWS,
      LAYOUT_DEFAULTS.overflow,
      'overflow must be shrink, fit, truncate, wrap or hide'
    ),
    lineHeight,
    avoid: bool(value.avoid, LAYOUT_DEFAULTS.avoid, 'avoid'),
  } satisfies TextBlock
}

type LabelOf = Pick<LabelLayout, 'width' | 'height' | 'marginX' | 'marginY'>

/**
 * The margins of a layout saved without them (early version 2): those of the built-in template
 * with labels of its size, else a custom template's.
 */
function templateMargins(width: number, height: number): Pick<LabelOf, 'marginX' | 'marginY'> {
  const template = Object.values(LABEL_TEMPLATES).find(
    t => Math.abs(t.label_width - width) < 0.01 && Math.abs(t.label_height - height) < 0.01
  )
  return {
    marginX: template?.label_margin_x ?? CUSTOM_LABEL_MARGIN_PT,
    marginY: template?.label_margin_y ?? CUSTOM_LABEL_MARGIN_PT,
  }
}

function layoutOf(value: unknown): LabelLayout {
  if (!isRecord(value)) fail('Not a label layout')
  if (value.version !== 1 && value.version !== 2) fail('Unsupported layout version')
  const v1 = value.version === 1
  onlyKeys(
    value,
    [
      'version',
      'id',
      'name',
      'gap',
      'blocks',
      ...(v1 ? [] : ['width', 'height', 'marginX', 'marginY']),
    ],
    'U'
  )
  let label: LabelOf | null = null
  if (!v1) {
    const [width, height] = (['width', 'height'] as const).map(key => {
      const v = value[key]
      if (!isNumber(v) || v <= 0 || v > LAYOUT_BOUNDS.labelSize) {
        fail(`Label ${key} must be more than 0 and at most ${LAYOUT_BOUNDS.labelSize} pt`)
      }
      return v
    })
    const own = templateMargins(width, height)
    const [marginX, marginY] = (['marginX', 'marginY'] as const).map(key => {
      const v = value[key] === undefined ? own[key] : value[key]
      if (!isNumber(v) || v < 0 || v > LAYOUT_BOUNDS.labelSize) {
        fail(`Label ${key} must be from 0 to ${LAYOUT_BOUNDS.labelSize} pt`)
      }
      return v
    })
    label = { width, height, marginX, marginY }
  }
  const { layoutIdLength, layoutNameLength, blocks: count, gap: gapBounds } = LAYOUT_BOUNDS
  const id = text(
    value.id,
    1,
    layoutIdLength,
    `Layout id must be 1 to ${layoutIdLength} characters`
  )
  const name = text(
    value.name,
    1,
    layoutNameLength,
    `Layout name must be 1 to ${layoutNameLength} characters`
  )
  const gap = value.gap === undefined ? LAYOUT_DEFAULTS.gap : value.gap
  if (!isNumber(gap) || gap < gapBounds.min || gap > gapBounds.max)
    fail(`Gap must be from ${gapBounds.min} to ${gapBounds.max} pt`)
  if (
    !Array.isArray(value.blocks) ||
    value.blocks.length < count.min ||
    value.blocks.length > count.max
  ) {
    fail(`A layout needs ${count.min} to ${count.max} blocks`)
  }
  const blocks = value.blocks.map((entry: unknown, i) => {
    try {
      return block(entry, label)
    } catch (error) {
      if (error instanceof Invalid) fail(`Block ${i + 1}: ${error.message}`)
      throw error
    }
  })
  if (new Set(blocks.map(b => b.id)).size !== blocks.length) fail('Block ids must be unique')
  const { width, height, marginX, marginY } = label ?? V1_LABEL
  const drawnOn = { width, height, marginX, marginY }
  const layout: LabelLayout = { version: 2, id, name, ...drawnOn, gap, blocks }
  if (JSON.stringify(layout).length > MAX_LAYOUT_JSON_LENGTH) fail('Layout is too large')
  return layout
}

/**
 * The layout `value` describes, with defaults filled in, or the first problem with it. A
 * version 1 layout comes back as version 2, drawn on `V1_LABEL`.
 */
export function validateLayout(value: unknown): LayoutResult {
  try {
    return { ok: true, layout: layoutOf(value) }
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: error.message }
    throw error
  }
}

/** Parse and validate layout JSON (an imported file, say). */
export function parseLayoutJson(raw: string): LayoutResult {
  if (raw.length > MAX_IMPORT_BYTES) return { ok: false, error: 'Layout is too large' }
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'Not valid JSON' }
  }
  return validateLayout(value)
}

/** Why `value` can't be a text block's template or fallback, or null when it can. */
export function templateError(value: string): string | null {
  try {
    template(text(value, 1, MAX_TEMPLATE_LENGTH, `Use 1 to ${MAX_TEMPLATE_LENGTH} characters`))
    return null
  } catch (error) {
    if (error instanceof Invalid) return error.message
    throw error
  }
}

/** Why `name` can't be a layout's name, or null when it can. */
export function layoutNameError(name: string): string | null {
  try {
    text(
      name,
      1,
      LAYOUT_BOUNDS.layoutNameLength,
      `Use 1 to ${LAYOUT_BOUNDS.layoutNameLength} characters`
    )
    return null
  } catch (error) {
    if (error instanceof Invalid) return error.message
    throw error
  }
}
