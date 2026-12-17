import {
  ALIGNS,
  FONT_IDS,
  OVERFLOWS,
  VALIGNS,
  type Block,
  type Condition,
  type IconBlock,
  type LabelLayout,
  type TextBlock,
} from '../types/labelLayout'
import { isIconField, isTextField, parseTemplate } from './layoutEngine/template'
import { isRecord } from './guards'

export const MAX_LAYOUT_JSON_LENGTH = 64_000
export const MAX_TEMPLATE_LENGTH = 200
export const MAX_NAME_LENGTH = 64
const MAX_BLOCKS = 40
const MAX_FALLBACKS = 5
const MAX_CONDITIONS = 4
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
  if (!Array.isArray(value) || value.length > MAX_CONDITIONS) {
    fail(`showWhen must be a list of at most ${MAX_CONDITIONS} conditions`)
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

function block(value: unknown): Block {
  if (!isRecord(value)) fail('not a block')
  if (value.type !== 'text' && value.type !== 'icon') fail("type must be 'text' or 'icon'")
  onlyKeys(value, value.type === 'text' ? TEXT_KEYS : ICON_KEYS, 'u')
  const id = text(value.id, 1, 40, 'id must be 1 to 40 characters')
  const [x, y] = (['x', 'y'] as const).map(key => {
    const v = value[key]
    if (!isNumber(v) || v < 0 || v >= 1) fail(`${key} must be at least 0 and less than 1`)
    return v
  })
  const [w, h] = (['w', 'h'] as const).map(key => {
    const v = value[key]
    if (!isNumber(v) || v <= 0 || v > 1) fail(`${key} must be more than 0 and at most 1`)
    return v
  })
  if (x + w > 1 + EDGE_TOLERANCE || y + h > 1 + EDGE_TOLERANCE) fail('runs off the label')
  const base = {
    id,
    x,
    y,
    w,
    h,
    align: choice(value.align, ALIGNS, 'left', 'align must be left, center or right'),
    valign: choice(value.valign, VALIGNS, 'top', 'valign must be top, middle or bottom'),
    showWhen: conditions(value.showWhen),
    locked: bool(value.locked, false, 'locked'),
  }
  if (value.type === 'icon') {
    if (value.source !== 'set_symbol' && value.source !== 'mana_symbol') {
      fail('source must be set_symbol or mana_symbol')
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
  if (!Array.isArray(fallbacks) || fallbacks.length > MAX_FALLBACKS) {
    fail(`fallbacks must be a list of at most ${MAX_FALLBACKS} templates`)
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
  const size = value.size
  if (!isNumber(size) || size < 4 || size > 72) fail('size must be from 4 to 72 pt')
  const minSize = value.minSize === undefined ? 4 : value.minSize
  if (!isNumber(minSize) || minSize < 4 || minSize > 72) fail('minSize must be from 4 to 72 pt')
  if (minSize > size) fail('minSize must not exceed size')
  const lineHeight = value.lineHeight === undefined ? 1.2 : value.lineHeight
  if (!isNumber(lineHeight) || lineHeight < 1 || lineHeight > 3)
    fail('lineHeight must be from 1 to 3')
  return {
    ...base,
    type: 'text',
    text: body,
    fallbacks: fallbacks as string[],
    font: value.font as TextBlock['font'],
    size,
    minSize,
    uppercase: bool(value.uppercase, false, 'uppercase'),
    overflow: choice(
      value.overflow,
      OVERFLOWS,
      'shrink',
      'overflow must be shrink, fit, truncate, wrap or hide'
    ),
    lineHeight,
    avoid: bool(value.avoid, true, 'avoid'),
  } satisfies TextBlock
}

function layoutOf(value: unknown): LabelLayout {
  if (!isRecord(value)) fail('Not a label layout')
  onlyKeys(value, ['version', 'id', 'name', 'gap', 'blocks'], 'U')
  if (value.version !== 1) fail('Unsupported layout version')
  const id = text(value.id, 1, 64, 'Layout id must be 1 to 64 characters')
  const name = text(value.name, 1, 80, 'Layout name must be 1 to 80 characters')
  const gap = value.gap === undefined ? 5 : value.gap
  if (!isNumber(gap) || gap < 0 || gap > 20) fail('Gap must be from 0 to 20 pt')
  if (!Array.isArray(value.blocks) || value.blocks.length < 1 || value.blocks.length > MAX_BLOCKS) {
    fail(`A layout needs 1 to ${MAX_BLOCKS} blocks`)
  }
  const blocks = value.blocks.map((entry: unknown, i) => {
    try {
      return block(entry)
    } catch (error) {
      if (error instanceof Invalid) fail(`Block ${i + 1}: ${error.message}`)
      throw error
    }
  })
  if (new Set(blocks.map(b => b.id)).size !== blocks.length) fail('Block ids must be unique')
  const layout: LabelLayout = { version: 1, id, name, gap, blocks }
  if (JSON.stringify(layout).length > MAX_LAYOUT_JSON_LENGTH) fail('Layout is too large')
  return layout
}

/** The layout `value` describes, with defaults filled in, or the first problem with it. */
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
  if (raw.length > MAX_LAYOUT_JSON_LENGTH) return { ok: false, error: 'Layout is too large' }
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'Not valid JSON' }
  }
  return validateLayout(value)
}
