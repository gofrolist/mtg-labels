import { describe, it, expect } from 'vitest'
import { countDividersPerSet, countLabelItems, expandByQuantity } from '../labelCount'

describe('countLabelItems', () => {
  it('returns the base count when there are no divider letters', () => {
    expect(countLabelItems(['a', 'b', 'c'], {}, false, 0)).toBe(3)
  })

  it('multiplies each selected item by the number of divider letters', () => {
    // 3 sets x 4 letters = 12 labels (mirrors the backend cross-product)
    expect(countLabelItems(['a', 'b', 'c'], {}, false, 4)).toBe(12)
  })

  it('applies per-item custom quantities, then multiplies by letters', () => {
    // (2 + 1 + 1) base x 3 letters = 12
    expect(countLabelItems(['a', 'b', 'c'], { a: 2 }, true, 3)).toBe(12)
  })

  it('ignores quantities when custom quantity is off', () => {
    expect(countLabelItems(['a', 'b'], { a: 50 }, false, 2)).toBe(4)
  })

  it('treats a missing custom quantity as 1', () => {
    expect(countLabelItems(['a', 'b'], {}, true, 1)).toBe(2)
  })
})

describe('countDividersPerSet', () => {
  it('is 1 when every axis is empty', () => {
    expect(countDividersPerSet(0, 0, 0)).toBe(1)
  })

  it('is the letter count when only letters are chosen', () => {
    expect(countDividersPerSet(26, 0, 0)).toBe(26)
  })

  it('is the type count when only types are chosen', () => {
    expect(countDividersPerSet(0, 3, 0)).toBe(3)
  })

  it('is the rarity count when only rarities are chosen', () => {
    expect(countDividersPerSet(0, 0, 4)).toBe(4)
  })

  it('crosses the axes that are chosen', () => {
    expect(countDividersPerSet(3, 2, 0)).toBe(6)
    expect(countDividersPerSet(3, 2, 2)).toBe(12)
  })
})

describe('expandByQuantity', () => {
  it('repeats each id once per copy, keeping the order', () => {
    expect(expandByQuantity(['a', 'b', 'c'], { a: 2, c: 3 }, true)).toEqual([
      'a',
      'a',
      'b',
      'c',
      'c',
      'c',
    ])
  })

  it('lists each id once when custom quantities are off', () => {
    expect(expandByQuantity(['a', 'b'], { a: 5 }, false)).toEqual(['a', 'b'])
  })

  it('agrees with countLabelItems', () => {
    const quantities = { a: 4, b: 1 }
    expect(expandByQuantity(['a', 'b', 'c'], quantities, true)).toHaveLength(
      countLabelItems(['a', 'b', 'c'], quantities, true, 0)
    )
  })
})
