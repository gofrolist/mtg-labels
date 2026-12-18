// @vitest-environment node
/**
 * The frontend validator's bounds and defaults must be the backend model's:
 * backend/tests/fixtures/label_layouts/layout-schema.json is its JSON schema,
 * written by `make layout-fixtures`.
 */
/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ALIGNS, OVERFLOWS, PINS_X, PINS_Y, VALIGNS } from '../types/labelLayout'
import {
  LAYOUT_BOUNDS,
  LAYOUT_DEFAULTS,
  MAX_TEMPLATE_LENGTH,
  validateLayout,
} from '../utils/layoutValidation'

interface Property {
  minimum?: number
  maximum?: number
  exclusiveMinimum?: number
  exclusiveMaximum?: number
  const?: unknown
  minLength?: number
  maxLength?: number
  minItems?: number
  maxItems?: number
  default?: unknown
  enum?: string[]
}
interface ObjectSchema {
  properties: Record<string, Property>
}

const schema = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL('../../../backend/tests/fixtures/label_layouts/layout-schema.json', import.meta.url)
    ),
    'utf8'
  )
) as ObjectSchema & { $defs: Record<string, ObjectSchema> }
const layout = schema.properties
const text = schema.$defs.TextBlock.properties
const icon = schema.$defs.IconBlock.properties

describe('layout bounds match the backend model', () => {
  it('bounds the layout', () => {
    expect(layout.id.maxLength).toBe(LAYOUT_BOUNDS.layoutIdLength)
    expect(layout.name.maxLength).toBe(LAYOUT_BOUNDS.layoutNameLength)
    expect(layout.blocks.minItems).toBe(LAYOUT_BOUNDS.blocks.min)
    expect(layout.blocks.maxItems).toBe(LAYOUT_BOUNDS.blocks.max)
    expect(layout.gap.minimum).toBe(LAYOUT_BOUNDS.gap.min)
    expect(layout.gap.maximum).toBe(LAYOUT_BOUNDS.gap.max)
    expect(layout.version.const).toBe(2)
    for (const key of ['width', 'height']) {
      expect(layout[key].exclusiveMinimum).toBe(0)
      expect(layout[key].maximum).toBe(LAYOUT_BOUNDS.labelSize)
    }
    for (const key of ['marginX', 'marginY']) {
      expect(layout[key].minimum).toBe(0)
      expect(layout[key].maximum).toBe(LAYOUT_BOUNDS.labelSize)
    }
  })

  it('bounds every block', () => {
    for (const block of [text, icon]) {
      expect(block.id.maxLength).toBe(LAYOUT_BOUNDS.blockIdLength)
      expect(block.showWhen.maxItems).toBe(LAYOUT_BOUNDS.conditions)
      expect(block.align.enum).toEqual([...ALIGNS])
      expect(block.valign.enum).toEqual([...VALIGNS])
      expect(block.pinX.enum).toEqual([...PINS_X])
      expect(block.pinY.enum).toEqual([...PINS_Y])
      expect(block.x.exclusiveMaximum).toBe(LAYOUT_BOUNDS.labelSize)
      expect(block.w.maximum).toBe(LAYOUT_BOUNDS.labelSize)
    }
  })

  it('bounds text blocks', () => {
    expect(text.text.maxLength).toBe(MAX_TEMPLATE_LENGTH)
    expect(text.fallbacks.maxItems).toBe(LAYOUT_BOUNDS.fallbacks)
    for (const key of ['size', 'minSize']) {
      expect(text[key].minimum).toBe(LAYOUT_BOUNDS.size.min)
      expect(text[key].maximum).toBe(LAYOUT_BOUNDS.size.max)
    }
    expect(text.lineHeight.minimum).toBe(LAYOUT_BOUNDS.lineHeight.min)
    expect(text.lineHeight.maximum).toBe(LAYOUT_BOUNDS.lineHeight.max)
    expect(text.overflow.enum).toEqual([...OVERFLOWS])
  })

  it('has the backend defaults', () => {
    expect(layout.gap.default).toBe(LAYOUT_DEFAULTS.gap)
    expect(text.minSize.default).toBe(LAYOUT_DEFAULTS.minSize)
    expect(text.lineHeight.default).toBe(LAYOUT_DEFAULTS.lineHeight)
    expect(text.overflow.default).toBe(LAYOUT_DEFAULTS.overflow)
    expect(text.uppercase.default).toBe(LAYOUT_DEFAULTS.uppercase)
    expect(text.avoid.default).toBe(LAYOUT_DEFAULTS.avoid)
    expect(text.align.default).toBe(LAYOUT_DEFAULTS.align)
    expect(text.valign.default).toBe(LAYOUT_DEFAULTS.valign)
    expect(text.locked.default).toBe(LAYOUT_DEFAULTS.locked)
    expect(text.pinX.default).toBe(LAYOUT_DEFAULTS.pinX)
    expect(text.pinY.default).toBe(LAYOUT_DEFAULTS.pinY)
  })

  it('fills in those defaults when validating', () => {
    const result = validateLayout({
      version: 2,
      id: 'x',
      name: 'X',
      width: 1,
      height: 1,
      marginX: 0,
      marginY: 0,
      blocks: [
        {
          id: 'a',
          type: 'text',
          x: 0,
          y: 0,
          w: 1,
          h: 1,
          text: 'A',
          font: 'InterRegular',
          size: 10,
        },
      ],
    })
    if (!result.ok) throw new Error(result.error)
    expect(result.layout.gap).toBe(LAYOUT_DEFAULTS.gap)
    expect(result.layout.blocks[0]).toMatchObject({
      minSize: LAYOUT_DEFAULTS.minSize,
      lineHeight: LAYOUT_DEFAULTS.lineHeight,
      overflow: LAYOUT_DEFAULTS.overflow,
      uppercase: LAYOUT_DEFAULTS.uppercase,
      avoid: LAYOUT_DEFAULTS.avoid,
      align: LAYOUT_DEFAULTS.align,
      valign: LAYOUT_DEFAULTS.valign,
      pinX: LAYOUT_DEFAULTS.pinX,
      pinY: LAYOUT_DEFAULTS.pinY,
      locked: LAYOUT_DEFAULTS.locked,
    })
  })
})
