import { describe, it, expect } from 'vitest'
import { groupSetsByType, filterSetsByQuery, filterTypesByQuery } from '../grouping'
import type { MTGSet } from '../../types'

const mockSets: MTGSet[] = [
  {
    id: '1',
    name: 'Test Set 1',
    code: 'TS1',
    set_type: 'expansion',
    card_count: 100,
    released_at: '2023-01-01',
    icon_svg_uri: null,
    scryfall_uri: null,
  },
  {
    id: '2',
    name: 'Test Set 2',
    code: 'TS2',
    set_type: 'expansion',
    card_count: 200,
    released_at: '2023-02-01',
    icon_svg_uri: null,
    scryfall_uri: null,
  },
  {
    id: '3',
    name: 'Core Set',
    code: 'CS1',
    set_type: 'core',
    card_count: 300,
    released_at: '2023-03-01',
    icon_svg_uri: null,
    scryfall_uri: null,
  },
]

describe('groupSetsByType', () => {
  it('groups sets by type', () => {
    const grouped = groupSetsByType(mockSets)
    expect(grouped.expansion).toHaveLength(2)
    expect(grouped.core).toHaveLength(1)
  })
})

describe('filterSetsByQuery', () => {
  it('matches the edited, default and official names', () => {
    const trek = {
      ...mockSets[0],
      id: 'trek',
      name: 'Star Trek Commander',
      set_type: 'commander',
    }
    expect(filterSetsByQuery([trek], 'cmdr star')).toHaveLength(1)
    expect(filterSetsByQuery([trek], 'trek commander')).toHaveLength(1)
    expect(filterSetsByQuery([trek], 'enterprise', { trek: 'Enterprise' })).toHaveLength(1)
    expect(filterSetsByQuery([trek], 'enterprise')).toHaveLength(0)
  })

  it('filters sets by name', () => {
    const filtered = filterSetsByQuery(mockSets, 'Test')
    expect(filtered).toHaveLength(2)
  })

  it('filters sets by code', () => {
    const filtered = filterSetsByQuery(mockSets, 'TS1')
    expect(filtered).toHaveLength(1)
    expect(filtered[0].code).toBe('TS1')
  })

  it('returns all sets when query is empty', () => {
    const filtered = filterSetsByQuery(mockSets, '')
    expect(filtered).toHaveLength(3)
  })

  it('is case-insensitive', () => {
    const filtered = filterSetsByQuery(mockSets, 'test')
    expect(filtered).toHaveLength(2)
  })

  it('ignores surrounding whitespace, e.g. from mobile autocomplete', () => {
    expect(filterSetsByQuery(mockSets, 'Core Set ')).toHaveLength(1)
    expect(filterSetsByQuery(mockSets, '  ts1 ')).toHaveLength(1)
  })

  it('returns all sets for a whitespace-only query', () => {
    expect(filterSetsByQuery(mockSets, '   ')).toHaveLength(3)
  })
})

describe('filterTypesByQuery', () => {
  const cardTypes = { White: ['Creature', 'Instant'], Blue: ['Sorcery'] }

  it('ignores surrounding whitespace', () => {
    expect(filterTypesByQuery(cardTypes, 'creature ')).toEqual({ White: ['Creature'] })
    expect(filterTypesByQuery(cardTypes, ' blue')).toEqual({ Blue: ['Sorcery'] })
  })

  it('returns everything for a whitespace-only query', () => {
    expect(filterTypesByQuery(cardTypes, '  ')).toBe(cardTypes)
  })
})
