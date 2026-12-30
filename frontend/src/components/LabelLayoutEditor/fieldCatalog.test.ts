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
    // Magic's rarities have no symbol of their own.
    const fields = [...TEXT_FIELD_IDS, ...ICON_FIELD_IDS].filter(id => id !== 'rarity_symbol')
    const listed = PALETTE_GROUPS.flatMap(g => g.fields)
    expect([...listed].sort()).toEqual([...fields, FREE_TEXT].sort())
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

  it('calls the name the list shows the set name, and Scryfall’s the official one', () => {
    expect(FIELD_LABELS.short_name).toBe('Set name')
    expect(FIELD_LABELS.name).toBe('Official set name')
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
  // Avery 5160: 189 × 72 pt.
  const label = { width: 189, height: 72 }

  it('makes a text block for a text field, centred on the point', () => {
    expect(newBlock('code', { x: 94.5, y: 36 }, 'b-1', label)).toEqual({
      id: 'b-1',
      type: 'text',
      x: 47.25,
      y: 27,
      w: 94.5,
      h: 18,
      // Dropped in the middle, no wider than half the label: it stays centred.
      pinX: 'center',
      pinY: 'top',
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
    expect(newBlock('mana_symbol', { x: 0, y: 0 }, 'b-2', label)).toMatchObject({
      type: 'icon',
      source: 'mana_symbol',
      x: 0,
      y: 0,
      w: 37.8,
      h: 28.8,
      pinX: 'left',
      pinY: 'top',
      align: 'center',
      valign: 'middle',
    })
    expect(newBlock(FREE_TEXT, { x: 94.5, y: 36 }, 'b-3', label)).toMatchObject({ text: 'Text' })
  })

  it('pins a block to the edges it is dropped near', () => {
    expect(newBlock('set_symbol', { x: 189, y: 72 }, 'b-4', label)).toMatchObject({
      pinX: 'right',
      pinY: 'bottom',
    })
  })

  it('makes blocks the validator accepts', () => {
    const blocks = [...TEXT_FIELD_IDS, ...ICON_FIELD_IDS, FREE_TEXT].map((f, i) =>
      newBlock(f, { x: 170, y: 65 }, `b-${i}`, label)
    )
    const drawnOn = { ...label, marginX: 7.2, marginY: 8 }
    const layout = { version: 2, id: 'x', name: 'X', ...drawnOn, gap: 5, blocks } as const
    expect(validateLayout(layout)).toEqual({ ok: true, layout })
  })
})
