import { describe, expect, it } from 'vitest'
import {
  layoutNameError,
  parseLayoutJson,
  templateError,
  validateLayout,
} from '../layoutValidation'
import { classicLayout } from '../layoutEngine/classic'
import { LABEL_TEMPLATES } from '../../constants/templates'

const text = {
  id: 'a',
  type: 'text',
  x: 0,
  y: 0,
  w: 1,
  h: 0.5,
  text: '{code}',
  font: 'InterRegular',
  size: 12,
}
// Drawn on a 1 × 1 pt label, so the blocks' points read as fractions of it.
const layout = (blocks: unknown[], extra: object = {}) => ({
  version: 2,
  id: 'mine',
  name: 'Mine',
  width: 1,
  height: 1,
  marginX: 0,
  marginY: 0,
  blocks,
  ...extra,
})

function errorOf(value: unknown): string {
  const result = validateLayout(value)
  if (result.ok) throw new Error('expected an invalid layout')
  return result.error
}

describe('validateLayout', () => {
  it('fills in the defaults', () => {
    const result = validateLayout(
      layout([text, { id: 'i', type: 'icon', x: 0.8, y: 0, w: 0.2, h: 0.5, source: 'set_symbol' }])
    )
    expect(result).toEqual({
      ok: true,
      layout: {
        version: 2,
        id: 'mine',
        name: 'Mine',
        width: 1,
        height: 1,
        marginX: 0,
        marginY: 0,
        gap: 5,
        blocks: [
          {
            ...text,
            pinX: 'left',
            pinY: 'top',
            align: 'left',
            valign: 'top',
            showWhen: [],
            locked: false,
            fallbacks: [],
            minSize: 4,
            uppercase: false,
            overflow: 'shrink',
            lineHeight: 1.2,
            avoid: true,
          },
          {
            id: 'i',
            type: 'icon',
            x: 0.8,
            y: 0,
            w: 0.2,
            h: 0.5,
            pinX: 'left',
            pinY: 'top',
            source: 'set_symbol',
            align: 'left',
            valign: 'top',
            showWhen: [],
            locked: false,
          },
        ],
      },
    })
  })

  it('takes a version 1 layout as drawn on Avery 5160, pinned to the edges it sits near', () => {
    const v1 = {
      version: 1,
      id: 'old',
      name: 'Old',
      blocks: [
        { ...text, w: 0.7, h: 0.3 },
        { id: 'i', type: 'icon', x: 0.8, y: 0.1, w: 0.15, h: 0.4, source: 'set_symbol' },
      ],
    }
    const result = validateLayout(v1)
    if (!result.ok) throw new Error(result.error)
    expect(result.layout).toMatchObject({
      version: 2,
      width: 189,
      height: 72,
      marginX: 7.2,
      marginY: 8,
    })
    expect(result.layout.blocks[0]).toMatchObject({
      x: 0,
      w: 0.7 * 189,
      h: 0.3 * 72,
      pinX: 'stretch',
      pinY: 'top',
    })
    expect(result.layout.blocks[1]).toMatchObject({ pinX: 'right', pinY: 'top' })
    // Pins are version 2 properties.
    expect(errorOf({ ...v1, blocks: [{ ...text, pinX: 'left' }] })).toBe(
      'Block 1: unknown property pinX'
    )
    expect(errorOf({ ...v1, width: 189 })).toBe('Unknown property width')
  })

  it('gives a version 2 layout saved without margins those of the template it was drawn on', () => {
    const marginsOn = (width: number, height: number) => {
      const saved = layout([text], { width, height, marginX: undefined, marginY: undefined })
      const result = validateLayout(JSON.parse(JSON.stringify(saved)))
      if (!result.ok) throw new Error(result.error)
      return [result.layout.marginX, result.layout.marginY]
    }
    expect(marginsOn(126, 48)).toEqual([5.76, 6.2]) // Avery 94208
    expect(marginsOn(150, 40)).toEqual([7.2, 7.2]) // a custom label
  })

  it('accepts Classic for every template', () => {
    for (const template of Object.values(LABEL_TEMPLATES)) {
      expect(validateLayout(classicLayout(template)).ok).toBe(true)
    }
  })

  it.each([
    [null, 'Not a label layout'],
    [{ ...layout([text]), extra: 1 }, 'Unknown property extra'],
    [layout([text], { version: 3 }), 'Unsupported layout version'],
    [
      { ...layout([text]), width: undefined },
      'Label width must be more than 0 and at most 5000 pt',
    ],
    [layout([text], { height: 5001 }), 'Label height must be more than 0 and at most 5000 pt'],
    [layout([text], { marginX: -1 }), 'Label marginX must be from 0 to 5000 pt'],
    [layout([{ ...text, pinX: 'top' }]), 'Block 1: pinX must be left, center, right or stretch'],
    [layout([{ ...text, pinY: 'left' }]), 'Block 1: pinY must be top, middle, bottom or stretch'],
    [layout([text], { id: '' }), 'Layout id must be 1 to 64 characters'],
    [layout([text], { name: 'x'.repeat(81) }), 'Layout name must be 1 to 80 characters'],
    [layout([text], { gap: 21 }), 'Gap must be from 0 to 20 pt'],
    [layout([]), 'A layout needs 1 to 40 blocks'],
    [
      layout(Array.from({ length: 41 }, (_, i) => ({ ...text, id: `b${i}` }))),
      'A layout needs 1 to 40 blocks',
    ],
    [layout([text, text]), 'Block ids must be unique'],
    [layout([{ ...text, type: 'shape' }]), "Block 1: type must be 'text' or 'icon'"],
    [layout([{ ...text, colour: 'red' }]), 'Block 1: unknown property colour'],
    [layout([{ ...text, id: '' }]), 'Block 1: id must be 1 to 40 characters'],
    [layout([{ ...text, x: -1 }]), 'Block 1: x must be at least 0 and less than 5000'],
    [layout([{ ...text, w: 0 }]), 'Block 1: w must be more than 0 and at most 5000'],
    [layout([{ ...text, x: 1 }]), 'Block 1: runs off the label'],
    [layout([{ ...text, x: 0.5, w: 0.6 }]), 'Block 1: runs off the label'],
    [layout([{ ...text, align: 'justify' }]), 'Block 1: align must be left, center or right'],
    [layout([{ ...text, valign: 'baseline' }]), 'Block 1: valign must be top, middle or bottom'],
    [
      layout([{ ...text, showWhen: Array(5).fill({ field: 'code', present: true }) }]),
      'Block 1: showWhen must be a list of at most 4 conditions',
    ],
    [
      layout([{ ...text, showWhen: [{ field: 'nope', present: true }] }]),
      'Block 1: unknown field nope in showWhen',
    ],
    [
      layout([{ ...text, showWhen: [{ field: 'code' }] }]),
      'Block 1: each showWhen condition needs a field and present: true or false',
    ],
    [layout([{ ...text, text: '' }]), 'Block 1: text must be 1 to 200 characters'],
    [layout([{ ...text, text: '{nope}' }]), 'Block 1: Unknown field {nope}'],
    [
      layout([{ ...text, fallbacks: ['{a}', 'b', 'c', 'd', 'e', 'f'] }]),
      'Block 1: fallbacks must be a list of at most 5 templates',
    ],
    [
      layout([{ ...text, fallbacks: ['ok', '{code:yy}'] }]),
      'Block 1: fallback 2: {code} takes no format',
    ],
    [layout([{ ...text, font: 'Comic' }]), 'Block 1: Unknown font Comic'],
    [layout([{ ...text, size: 73 }]), 'Block 1: size must be from 4 to 72 pt'],
    [layout([{ ...text, minSize: 3 }]), 'Block 1: minSize must be from 4 to 72 pt'],
    [layout([{ ...text, minSize: 13 }]), 'Block 1: minSize must not exceed size'],
    [
      layout([{ ...text, overflow: 'scroll' }]),
      'Block 1: overflow must be shrink, fit, truncate, wrap or hide',
    ],
    [layout([{ ...text, lineHeight: 0.9 }]), 'Block 1: lineHeight must be from 1 to 3'],
    [layout([{ ...text, uppercase: 'yes' }]), 'Block 1: uppercase must be true or false'],
    [
      layout([{ id: 'i', type: 'icon', x: 0, y: 0, w: 1, h: 1, source: 'logo' }]),
      'Block 1: source must be one of set_symbol, mana_symbol, rarity_symbol',
    ],
    [
      layout([{ ...text, fallbacks: null }]),
      'Block 1: fallbacks must be a list of at most 5 templates',
    ],
    [layout([{ ...text, minSize: null }]), 'Block 1: minSize must be from 4 to 72 pt'],
    [layout([{ ...text, lineHeight: null }]), 'Block 1: lineHeight must be from 1 to 3'],
    [layout([text], { gap: null }), 'Gap must be from 0 to 20 pt'],
    [
      layout([{ ...text, showWhen: [{ field: 'code', present: true, extra: 1 }] }]),
      'Block 1: showWhen condition: unknown property extra',
    ],
    [layout([{ ...text, fallbacks: [1] }]), 'Block 1: fallback 1 must be 1 to 200 characters'],
  ])('rejects %j', (value, message) => {
    expect(errorOf(value)).toBe(message)
  })

  it.each([
    ['name', layout([text], { name: '\ud800' })],
    ['layout id', layout([text], { id: 'a\udfff' })],
    ['block id', layout([{ ...text, id: '\udc00' }])],
    ['block text', layout([{ ...text, text: 'a\udc00' }])],
    ['fallback', layout([{ ...text, fallbacks: ['{code}\ud800'] }])],
  ])('rejects a lone surrogate in the %s', (_where, value) => {
    expect(validateLayout(value).ok).toBe(false)
  })

  it('accepts a paired surrogate (an emoji)', () => {
    expect(validateLayout(layout([text], { name: 'Fire 🔥' })).ok).toBe(true)
  })

  it('accepts what the backend accepts at the edges', () => {
    expect(
      validateLayout(layout([{ ...text, size: 4, minSize: 4, x: 0.5, w: 0.5000005 }])).ok
    ).toBe(true)
  })

  it('cuts a long unknown name in the message', () => {
    expect(errorOf(layout([{ ...text, font: 'x'.repeat(500) }]))).toBe(
      `Block 1: Unknown font ${'x'.repeat(61)}...`
    )
  })

  it('rejects a layout whose JSON is too large', () => {
    const big = Array.from({ length: 40 }, (_, i) => ({
      ...text,
      id: `b${i}`,
      text: '😀'.repeat(200),
      fallbacks: Array(5).fill('😀'.repeat(200)),
    }))
    expect(errorOf(layout(big))).toBe('Layout is too large')
  })
})

describe('parseLayoutJson', () => {
  it('measures the compact JSON, so an exported (pretty) layout near the cap re-imports', () => {
    const blocks = Array.from({ length: 40 }, (_, i) => ({
      ...text,
      id: `b${i}`,
      text: 'a'.repeat(200),
      fallbacks: Array(5).fill('b'.repeat(200)),
    }))
    const valid = validateLayout(layout(blocks))
    if (!valid.ok) throw new Error(valid.error)
    expect(JSON.stringify(valid.layout).length).toBeLessThanOrEqual(64_000)
    const pretty = JSON.stringify(valid.layout, null, 2)
    expect(pretty.length).toBeGreaterThan(64_000)
    expect(parseLayoutJson(pretty).ok).toBe(true)
  })

  it('parses and validates', () => {
    expect(parseLayoutJson(JSON.stringify(layout([text]))).ok).toBe(true)
  })

  it('explains bad JSON', () => {
    expect(parseLayoutJson('{')).toEqual({ ok: false, error: 'Not valid JSON' })
  })

  it('refuses oversized input before parsing', () => {
    expect(parseLayoutJson(' '.repeat(256_001))).toEqual({
      ok: false,
      error: 'Layout is too large',
    })
  })
})

describe('templateError', () => {
  it('accepts a template with known fields', () => {
    expect(templateError('{code} - {released:MMM yyyy}')).toBeNull()
  })

  it('names the problem', () => {
    expect(templateError('')).toBe('Use 1 to 200 characters')
    expect(templateError('x'.repeat(201))).toBe('Use 1 to 200 characters')
    expect(templateError('{foo}')).toBe('Unknown field {foo}')
    expect(templateError('{code')).toMatch(/Unmatched brace/)
    expect(templateError('\ud800')).toBe('Use 1 to 200 characters')
  })
})

describe('layoutNameError', () => {
  it('accepts 1 to 80 characters', () => {
    expect(layoutNameError('My layout')).toBeNull()
    expect(layoutNameError('')).toBe('Use 1 to 80 characters')
    expect(layoutNameError('x'.repeat(81))).toBe('Use 1 to 80 characters')
  })
})
