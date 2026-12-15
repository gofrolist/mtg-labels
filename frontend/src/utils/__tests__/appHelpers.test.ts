import { describe, it, expect } from 'vitest'
import { isSetFilterModified } from '../filtering'
import { filterTypesByQuery } from '../grouping'
import { allDividerTypeIds } from '../dividerTypes'
import {
  convertTemplateUnit,
  labelsPerPage,
  presetToCustom,
  templateBadgeLabel,
} from '../templateUtils'
import {
  DEFAULT_IGNORED_SET_CODES,
  DEFAULT_MINIMUM_SET_SIZE,
  DEFAULT_SET_TYPES,
} from '../../constants/setFilterDefaults'

const DEFAULTS = {
  activeSetTypes: [...DEFAULT_SET_TYPES],
  ignoredSetCodes: [...DEFAULT_IGNORED_SET_CODES],
  minimumSetSize: DEFAULT_MINIMUM_SET_SIZE,
}

describe('isSetFilterModified', () => {
  it('is false for the defaults, in any order and case', () => {
    expect(isSetFilterModified(DEFAULTS)).toBe(false)
    expect(
      isSetFilterModified({
        ...DEFAULTS,
        activeSetTypes: [...DEFAULT_SET_TYPES].reverse(),
        ignoredSetCodes: DEFAULT_IGNORED_SET_CODES.map(c => c.toUpperCase()),
      })
    ).toBe(false)
  })

  it('is true when any setting differs', () => {
    expect(isSetFilterModified({ ...DEFAULTS, minimumSetSize: 0 })).toBe(true)
    expect(isSetFilterModified({ ...DEFAULTS, activeSetTypes: ['core'] })).toBe(true)
    expect(isSetFilterModified({ ...DEFAULTS, ignoredSetCodes: [] })).toBe(true)
  })
})

describe('filterTypesByQuery', () => {
  const types = { White: ['Creature', 'Instant'], Blue: ['Creature'] }

  it('returns everything for a blank query', () => {
    expect(filterTypesByQuery(types, '  ')).toBe(types)
  })

  it('matches type names and drops colors left empty', () => {
    expect(filterTypesByQuery(types, 'inst')).toEqual({ White: ['Instant'] })
  })

  it('keeps all of a color whose name matches', () => {
    expect(filterTypesByQuery(types, 'blue')).toEqual({ Blue: ['Creature'] })
  })
})

describe('allDividerTypeIds', () => {
  it('lists Color:Type ids in picker order', () => {
    expect(allDividerTypeIds({ White: ['Creature', 'Instant'], Blue: ['Creature'] })).toEqual([
      'White:Creature',
      'White:Instant',
      'Blue:Creature',
    ])
  })
})

describe('templateBadgeLabel', () => {
  const saved = [{ id: 'x1', name: 'My sheet' }]

  it('names the preset', () => {
    expect(templateBadgeLabel('avery5160', false, saved)).toBe('Avery 5160/8460')
  })

  it('names a saved template, or falls back to "custom"', () => {
    expect(templateBadgeLabel('saved:x1', true, saved)).toBe('My sheet')
    expect(templateBadgeLabel('saved:gone', true, saved)).toBe('custom')
    expect(templateBadgeLabel(null, true, saved)).toBe('custom')
  })

  it('has no label without a template', () => {
    expect(templateBadgeLabel(null, false, saved)).toBeUndefined()
  })
})

describe('labelsPerPage', () => {
  const custom = { ...presetToCustom('avery5160', 'in'), columns: 2, rows: 5 }

  it('uses the custom grid only when the custom template is on', () => {
    expect(labelsPerPage('avery5160', true, custom)).toBe(10)
    expect(labelsPerPage('avery5160', false, custom)).toBe(30)
  })

  it('falls back to Avery 5160 for an unknown or saved id', () => {
    expect(labelsPerPage('saved:x1', false, null)).toBe(30)
    expect(labelsPerPage(null, true, null)).toBe(30)
  })
})

describe('convertTemplateUnit', () => {
  it('converts every length and keeps the grid', () => {
    const inches = presetToCustom('avery5160', 'in')
    const mm = convertTemplateUnit(inches, 'mm')
    expect(mm.unit).toBe('mm')
    expect(mm.pageWidth).toBeCloseTo(215.9, 1)
    expect(mm.labelWidth).toBeCloseTo(inches.labelWidth * 25.4, 1)
    expect(mm.marginTop).toBeCloseTo(inches.marginTop * 25.4, 1)
    expect([mm.columns, mm.rows]).toEqual([inches.columns, inches.rows])
  })
})
