import { describe, it, expect } from 'vitest'
import { toSetIconsMap } from '../useSetIcons'

const CIRCLE = '<svg><circle/></svg>'
const RECT = '<svg><rect/></svg>'

describe('toSetIconsMap', () => {
  it('expands the deduplicated shape into set id → svg', () => {
    const body = { icons: [CIRCLE, RECT], sets: { parent: 0, commander: 0, other: 1 } }

    expect(toSetIconsMap(body)).toEqual({ parent: CIRCLE, commander: CIRCLE, other: RECT })
  })

  it('skips entries whose index is out of range or not a number', () => {
    const body = { icons: [CIRCLE], sets: { ok: 0, missing: 5, bad: '0' } }

    expect(toSetIconsMap(body)).toEqual({ ok: CIRCLE })
  })

  it('accepts the older flat shape (still in HTTP caches)', () => {
    expect(toSetIconsMap({ 'set-a': CIRCLE, 'set-b': RECT })).toEqual({
      'set-a': CIRCLE,
      'set-b': RECT,
    })
  })

  it('drops non-string values from the flat shape', () => {
    expect(toSetIconsMap({ 'set-a': CIRCLE, 'set-b': 42 })).toEqual({ 'set-a': CIRCLE })
  })

  it.each([null, undefined, 'oops', 42, [CIRCLE]])('returns an empty map for %j', body => {
    expect(toSetIconsMap(body)).toEqual({})
  })
})
