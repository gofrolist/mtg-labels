import { describe, expect, it } from 'vitest'
import {
  FIELD_LABELS,
  FONT_LABELS,
  FREE_TEXT,
  fieldToken,
  isPaletteField,
  newBlock,
  PALETTE_GROUPS,
} from './fieldCatalog'
import { FONT_IDS, ICON_FIELD_IDS, TEXT_FIELD_IDS } from '../../types/labelLayout'
import { validateLayout } from '../../utils/layoutValidation'

describe('field catalog', () => {
  it('lists every field once, plus free text', () => {
    const listed = PALETTE_GROUPS.flatMap(g => g.fields)
    expect([...listed].sort()).toEqual([...TEXT_FIELD_IDS, ...ICON_FIELD_IDS, FREE_TEXT].sort())
    expect(PALETTE_GROUPS.map(g => g.title)).toEqual([
      'Set',
      'Divider',
      'Card type',
      'Icon',
      'Other',
    ])
  })

  it('names every field and font', () => {
    for (const id of [...TEXT_FIELD_IDS, ...ICON_FIELD_IDS]) expect(FIELD_LABELS[id]).toBeTruthy()
    for (const id of FONT_IDS) expect(FONT_LABELS[id]).toBeTruthy()
  })

  it('recognises palette field ids', () => {
    expect(isPaletteField('code')).toBe(true)
    expect(isPaletteField('mana_symbol')).toBe(true)
    expect(isPaletteField(FREE_TEXT)).toBe(true)
    expect(isPaletteField('toString')).toBe(false)
  })

  it('gives text fields a token', () => {
    expect(fieldToken('released')).toBe('{released}')
    expect(fieldToken('set_symbol')).toBeNull()
    expect(fieldToken(FREE_TEXT)).toBeNull()
  })
})

describe('newBlock', () => {
  it('makes a text block for a text field, centred on the point', () => {
    expect(newBlock('code', { x: 0.5, y: 0.5 }, 'b-1')).toEqual({
      id: 'b-1',
      type: 'text',
      x: 0.25,
      y: 0.375,
      w: 0.5,
      h: 0.25,
      align: 'left',
      valign: 'top',
      showWhen: [],
      locked: false,
      text: '{code}',
      fallbacks: [],
      font: 'SourceSansProRegular',
      size: 10,
      minSize: 6,
      uppercase: false,
      overflow: 'shrink',
      lineHeight: 1.2,
      avoid: true,
    })
  })

  it('makes an icon block for an icon field and plain text for free text', () => {
    expect(newBlock('mana_symbol', { x: 0, y: 0 }, 'b-2')).toMatchObject({
      type: 'icon',
      source: 'mana_symbol',
      x: 0,
      y: 0,
      w: 0.2,
      h: 0.4,
      align: 'center',
      valign: 'middle',
    })
    expect(newBlock(FREE_TEXT, { x: 0.5, y: 0.5 }, 'b-3')).toMatchObject({ text: 'Text' })
  })

  it('makes blocks the validator accepts', () => {
    const blocks = [...TEXT_FIELD_IDS, ...ICON_FIELD_IDS, FREE_TEXT].map((f, i) =>
      newBlock(f, { x: 0.9, y: 0.9 }, `b-${i}`)
    )
    const result = validateLayout({ version: 1, id: 'x', name: 'X', gap: 5, blocks })
    expect(result).toEqual({ ok: true, layout: { version: 1, id: 'x', name: 'X', gap: 5, blocks } })
  })
})
