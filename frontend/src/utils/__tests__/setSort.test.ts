import { describe, it, expect } from 'vitest'
import type { MTGSet } from '../../types'
import { groupSetsByType } from '../grouping'
import { sortSets } from '../setSort'

const set = (id: string, name: string, released_at: string | null, set_type = 'core'): MTGSet => ({
  id,
  name,
  code: id,
  set_type,
  card_count: 100,
  released_at,
  icon_svg_uri: null,
  scryfall_uri: null,
})

// Newest first, as Scryfall lists them.
const SETS = [
  set('c', 'Magic 2015', '2014-07-18'),
  set('d', 'Zendikar', '2009-10-02', 'expansion'),
  set('b', 'magic 9', '2009-07-17'),
  set('a', 'Alpha', '1993-08-05'),
]
const ids = (sets: MTGSet[]) => sets.map(s => s.id).join('')

describe('sortSets', () => {
  it.each([
    ['newest', 'cdba'],
    ['oldest', 'abdc'],
    ['name', 'abcd'],
    ['name-desc', 'dcba'],
    ['code', 'abcd'],
  ] as const)('sorts by %s', (sort, expected) => {
    expect(ids(sortSets(SETS, sort))).toBe(expected)
    expect(ids(SETS)).toBe('cdba')
  })

  it('sorts by the name the user gave a set', () => {
    expect(ids(sortSets(SETS, 'name', { d: 'Aardvark' }))).toBe('dabc')
  })

  it('puts sets without a date last when sorting oldest first', () => {
    expect(ids(sortSets([set('x', 'X', null), ...SETS], 'oldest'))).toBe('abdcx')
  })

  it('sorts inside each group and leaves the groups in place', () => {
    const groups = groupSetsByType(SETS, 'oldest')
    expect(Object.keys(groups)).toEqual(['core', 'expansion'])
    expect(ids(groups.core)).toBe('abc')
  })
})
