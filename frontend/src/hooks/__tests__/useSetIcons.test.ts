import { describe, it, expect } from 'vitest'
import { svgDataUri, toRarityIconsMap, toSetIconsMap } from '../useSetIcons'

const CIRCLE = '<svg><circle/></svg>'
const RECT = '<svg><rect/></svg>'
const CIRCLE_URI = 'data:image/svg+xml,%3Csvg%3E%3Ccircle%2F%3E%3C%2Fsvg%3E'
const RECT_URI = svgDataUri(RECT)

describe('toSetIconsMap', () => {
  it('expands the deduplicated shape into set id → icon data URI', () => {
    const body = { icons: [CIRCLE, RECT], sets: { parent: 0, commander: 0, other: 1 } }

    expect(toSetIconsMap(body)).toEqual({
      parent: CIRCLE_URI,
      commander: CIRCLE_URI,
      other: RECT_URI,
    })
  })

  it('skips entries whose index is out of range or not a number', () => {
    const body = { icons: [CIRCLE], sets: { ok: 0, missing: 5, bad: '0' } }

    expect(toSetIconsMap(body)).toEqual({ ok: CIRCLE_URI })
  })

  it('accepts the older flat shape (still in HTTP caches)', () => {
    expect(toSetIconsMap({ 'set-a': CIRCLE, 'set-b': RECT })).toEqual({
      'set-a': CIRCLE_URI,
      'set-b': RECT_URI,
    })
  })

  it('drops non-string values from the flat shape', () => {
    expect(toSetIconsMap({ 'set-a': CIRCLE, 'set-b': 42 })).toEqual({ 'set-a': CIRCLE_URI })
  })

  it.each([null, undefined, 'oops', 42, [CIRCLE]])('returns an empty map for %j', body => {
    expect(toSetIconsMap(body)).toEqual({})
  })
})

describe('toRarityIconsMap', () => {
  it('reads the symbols of a game whose rarities have them', () => {
    expect(toRarityIconsMap({ icons: [], sets: {}, rarities: { common: CIRCLE } })).toEqual({
      common: CIRCLE_URI,
    })
  })

  it.each([null, { icons: [], sets: {} }, { rarities: 'oops' }])('is empty for %j', body => {
    expect(toRarityIconsMap(body)).toEqual({})
  })
})
