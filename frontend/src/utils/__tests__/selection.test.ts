import { describe, it, expect } from 'vitest'
import type { MTGSet } from '../../types'
import {
  addIds,
  clampQuantity,
  knownSetIds,
  parseQuantities,
  removeIds,
  toggleId,
} from '../selection'

describe('clampQuantity', () => {
  it('keeps a whole number from 1 to 100', () => {
    expect(clampQuantity(0)).toBe(1)
    expect(clampQuantity(-4)).toBe(1)
    expect(clampQuantity(250)).toBe(100)
    expect(clampQuantity(2.6)).toBe(3)
  })
})

describe('parseQuantities', () => {
  it('clamps each entry and drops the ones that are not finite numbers', () => {
    expect(parseQuantities({ a: 3, b: 500, c: '2', d: Number.NaN, e: 1.4 })).toEqual({
      a: 3,
      b: 100,
      e: 1,
    })
  })

  it('is empty for anything but an object', () => {
    expect(parseQuantities(null)).toEqual({})
    expect(parseQuantities([1, 2])).toEqual({})
    expect(parseQuantities('x')).toEqual({})
  })
})

describe('id list helpers', () => {
  it('toggleId removes a present id and appends a missing one', () => {
    expect(toggleId(['a', 'b'], 'a')).toEqual(['b'])
    expect(toggleId(['a'], 'b')).toEqual(['a', 'b'])
  })

  it('addIds appends only new ids, in order', () => {
    expect(addIds(['a', 'b'], ['b', 'c', 'a', 'd'])).toEqual(['a', 'b', 'c', 'd'])
  })

  it('removeIds drops every listed id', () => {
    expect(removeIds(['a', 'b', 'c'], ['a', 'c', 'z'])).toEqual(['b'])
  })
})

describe('knownSetIds', () => {
  const sets = ['a', 'b', 'c', 'a'].map(id => ({ id }) as MTGSet)

  it('keeps the selected ids that exist, once each, in the order of the sets', () => {
    expect(knownSetIds(['c', 'gone', 'a'], sets)).toEqual(['a', 'c'])
  })

  it('keeps every id while the sets have not loaded', () => {
    expect(knownSetIds(['c', 'gone'], [])).toEqual(['c', 'gone'])
  })
})
