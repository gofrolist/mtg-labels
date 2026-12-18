import { describe, it, expect } from 'vitest'
import {
  clampGridAxis,
  customTemplateError,
  isLabelTooShort,
  minLabelHeight,
} from '../templateValidation'
import { labelsPerPage, presetToCustom } from '../templateUtils'
import { LABEL_TEMPLATES } from '../../constants/templates'

const VALID = presetToCustom('avery5160', 'in')

describe('customTemplateError', () => {
  it('accepts a preset-derived template', () => {
    expect(customTemplateError(VALID)).toBeNull()
  })

  it.each([0, -1, 2.5, 101, NaN])('rejects %s columns', columns => {
    expect(customTemplateError({ ...VALID, columns })).toMatch(/Columns must be a whole number/)
  })

  it('rejects a zero label size but allows zero margins and gaps', () => {
    expect(customTemplateError({ ...VALID, labelWidth: 0 })).toMatch(/Label width/)
    expect(
      customTemplateError({
        ...VALID,
        marginLeft: 0,
        marginTop: 0,
        horizontalGap: 0,
        verticalGap: 0,
      })
    ).toBeNull()
  })

  it('rejects negative or non-finite lengths', () => {
    expect(customTemplateError({ ...VALID, verticalGap: -0.1 })).toMatch(/Vertical gap/)
    expect(customTemplateError({ ...VALID, pageWidth: Infinity })).toMatch(/Page width/)
  })

  it('rejects a length over the backend maximum, in any unit', () => {
    // 5000 pt is about 69.4 in / 1763.9 mm.
    expect(customTemplateError({ ...VALID, pageHeight: 70 })).toMatch(/too large/)
    expect(customTemplateError({ ...VALID, pageHeight: 69 })).toBeNull()
  })
})

describe('clampGridAxis', () => {
  it('keeps a grid axis between 1 and 100', () => {
    expect([0, -3, 2.7, 100000, NaN].map(clampGridAxis)).toEqual([1, 1, 2, 100, 1])
  })
})

describe('labelsPerPage with a grid being edited', () => {
  it('never returns 0 (which would show "Infinity pages")', () => {
    expect(labelsPerPage(null, true, { ...VALID, columns: 0 })).toBe(VALID.rows)
  })
})

describe('minLabelHeight', () => {
  it('rounds the minimum up in each unit', () => {
    // 42.9 pt is 15.134 mm / 1.5134 cm / 0.5958 in.
    expect(minLabelHeight('mm')).toBe(15.14)
    expect(minLabelHeight('cm')).toBe(1.52)
    expect(minLabelHeight('in')).toBe(0.6)
  })

  it("rounds a layout's minimum up without floating-point error", () => {
    // 43.2 pt is exactly 0.6 in, though 43.2 / 72 * 100 is 60.00000000000001.
    expect(minLabelHeight('in', 43.2)).toBe(0.6)
    expect(minLabelHeight('in', 43.21)).toBe(0.61)
  })
})

describe('isLabelTooShort', () => {
  const mm = presetToCustom('avery5160', 'mm')

  it('flags labels below the minimum and accepts the minimum itself', () => {
    expect(isLabelTooShort({ ...mm, labelHeight: 10 })).toBe(true)
    expect(isLabelTooShort({ ...mm, labelHeight: 15.13 })).toBe(true)
    expect(isLabelTooShort({ ...mm, labelHeight: 15.14 })).toBe(false)
  })

  it.each(Object.keys(LABEL_TEMPLATES))('accepts the %s preset', id => {
    expect(isLabelTooShort(presetToCustom(id, 'mm'))).toBe(false)
  })
})
