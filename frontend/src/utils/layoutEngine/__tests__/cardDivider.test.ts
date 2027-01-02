import { describe, expect, it } from 'vitest'
import {
  CARD_DIVIDER_ID,
  CLASSIC_ID,
  type IconSizes,
  type LabelItem,
} from '../../../types/labelLayout'
import { LABEL_TEMPLATES } from '../../../constants/templates'
import { labelGeometry, presetToCustom } from '../../templateUtils'
import { validateLayout } from '../../layoutValidation'
import { builtInLayout } from '../builtIn'
import { cardDividerLayout } from '../cardDivider'
import { labelFields } from '../fields'
import { fontMetrics, stringWidth } from '../fonts'
import { planLabel } from '../planner'

const SHEETS = ['cards-a4', 'cards-letter']
const LONG_NAME = 'The Lord of the Rings: Tales of Middle-earth'
const SET: LabelItem = {
  name: LONG_NAME,
  short_name: LONG_NAME,
  code: 'ltr',
  released_at: '2023-09-23',
  card_count: 854,
}
const ICON = [100, 100] as const
const ALL: IconSizes = { set_symbol: ICON }
const DIVIDED = { divider_color: 'Multicolor', divider_type: 'Planeswalker' }

/** Every kind of card: what it is, its data, its icons and the picture it shows. */
const KINDS: [string, LabelItem, IconSizes, string][] = [
  ['a set', SET, ALL, 'picture-set'],
  [
    'a name of four lines',
    { ...SET, short_name: 'Teenage Mutant Ninja Turtles Eternal Front Cards' },
    ALL,
    'picture-set',
  ],
  ['a tinted rarity', { ...SET, rarity: 'common' }, ALL, 'picture-set'],
  [
    'a rarity with a symbol',
    { ...SET, rarity: 'common' },
    { ...ALL, rarity_symbol: ICON },
    'picture-rarity',
  ],
  ['a letter', { ...SET, letter: 'W' }, ALL, 'letter'],
  [
    'a rarity and a letter',
    { ...SET, rarity: 'common', letter: 'Q' },
    { ...ALL, rarity_symbol: ICON },
    'letter',
  ],
  ['a card type', { ...SET, ...DIVIDED }, { ...ALL, mana_symbol: ICON }, 'picture-color'],
  [
    'everything at once',
    { ...SET, ...DIVIDED, rarity: 'common' },
    { ...ALL, mana_symbol: ICON, rarity_symbol: ICON },
    'picture-color',
  ],
]

const geometryOf = (id: string) => labelGeometry(id, false, null)

function plan(id: string, item: LabelItem, icons: IconSizes) {
  const geometry = geometryOf(id)
  const { label_width: width, label_height: height } = geometry
  const ops = planLabel(
    cardDividerLayout(geometry)!,
    width,
    height,
    labelFields(item, 'sets'),
    icons,
    [geometry.label_margin_x, geometry.label_margin_y]
  )
  const boxes = ops.map(op =>
    op.kind === 'icon'
      ? { id: op.blockId, x0: op.x, y0: op.y, x1: op.x + op.w, y1: op.y + op.h }
      : {
          id: op.blockId,
          x0: op.x,
          y0: op.baseline - fontMetrics(op.font).ascent * op.size,
          x1: op.x + stringWidth(op.text, op.font, op.size),
          y1: op.baseline - fontMetrics(op.font).descent * op.size,
        }
  )
  return { ops, boxes, width, height }
}

describe.each(SHEETS)('Card divider on %s', id => {
  it('is a layout the backend accepts', () => {
    const layout = cardDividerLayout(geometryOf(id))!
    expect(layout.id).toBe(CARD_DIVIDER_ID)
    expect(validateLayout(layout)).toEqual({ ok: true, layout })
  })

  it.each(KINDS)(
    'prints %s on the card, with nothing overlapping',
    (_kind, item, icons, picture) => {
      const { boxes, width, height } = plan(id, item, icons)
      const ids = boxes.map(b => b.id)
      expect(ids.filter(i => i.startsWith('picture') || i === 'letter')).toEqual([picture])
      expect(ids).toContain('set-symbol')
      expect(ids.filter(i => i.startsWith('subtitle'))).toHaveLength(1)
      for (const box of boxes) {
        expect(box.x0, box.id).toBeGreaterThanOrEqual(7.2)
        expect(box.y0, box.id).toBeGreaterThanOrEqual(7.2)
        expect(box.x1, box.id).toBeLessThanOrEqual(width - 7.2)
        expect(box.y1, box.id).toBeLessThanOrEqual(height - 7.2)
      }
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          // A paragraph's own lines are set tighter than their boxes.
          if (a.id === b.id) continue
          const apart = a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0
          expect(apart, `${a.id} and ${b.id}`).toBe(true)
        }
      }
    }
  )

  it('wraps a long name over several lines without cutting it', () => {
    const title = plan(id, SET, ALL).ops.flatMap(op =>
      op.kind === 'text' && op.blockId === 'title' ? [op.text] : []
    )
    expect(title).toHaveLength(3)
    expect(title.join(' ')).toBe(LONG_NAME)
  })

  it('counts the cards of a whole set only', () => {
    const counted = KINDS.filter(([, item, icons]) =>
      plan(id, item, icons).boxes.some(b => b.id === 'card-count')
    )
    expect(counted.map(([kind]) => kind)).toEqual(['a set', 'a name of four lines'])
  })
})

describe('builtInLayout', () => {
  it.each(Object.keys(LABEL_TEMPLATES))('on %s is Card divider only for a card sheet', id => {
    expect(builtInLayout(geometryOf(id)).id).toBe(
      SHEETS.includes(id) ? CARD_DIVIDER_ID : CLASSIC_ID
    )
  })

  it('stays Card divider on a card sheet the user edits', () => {
    const custom = { ...presetToCustom('cards-a4', 'mm'), marginTop: 10 }
    expect(builtInLayout(labelGeometry(null, true, custom)).id).toBe(CARD_DIVIDER_ID)
  })

  it('is Classic on a custom template of that size not made from a card sheet', () => {
    const { cardDividers, ...custom } = presetToCustom('cards-a4', 'mm')
    expect(cardDividers).toBe(true)
    expect(builtInLayout(labelGeometry(null, true, custom)).id).toBe(CLASSIC_ID)
  })

  it('is Classic once an edited card has no room for the divider', () => {
    const custom = { ...presetToCustom('cards-a4', 'mm'), labelHeight: 40 }
    expect(builtInLayout(labelGeometry(null, true, custom)).id).toBe(CLASSIC_ID)
  })
})
