import { describe, it, expect } from 'vitest'
import {
  round2,
  snapPageSize,
  presetToCustom,
  getPresetUnit,
  pageSizeKey,
  labelGeometry,
} from '../templateUtils'

describe('round2', () => {
  it('rounds to 2 decimal places', () => {
    expect(round2(1.005)).toBe(1)
    expect(round2(1.555)).toBe(1.56)
    expect(round2(2.0)).toBe(2)
  })
})

describe('getPresetUnit', () => {
  it('returns in for US Letter presets', () => {
    expect(getPresetUnit('avery5160')).toBe('in')
  })

  it('returns mm for A4 presets', () => {
    expect(getPresetUnit('averyl7160')).toBe('mm')
  })

  it('defaults to avery5160 for unknown IDs', () => {
    expect(getPresetUnit('nonexistent')).toBe('in')
  })
})

describe('snapPageSize', () => {
  it('snaps near-A4 values', () => {
    expect(snapPageSize(209.99, 297.01, 'mm')).toEqual({ width: 210, height: 297 })
  })

  it('snaps near-letter values', () => {
    expect(snapPageSize(8.499, 10.999, 'in')).toEqual({ width: 8.5, height: 11 })
  })

  it('rounds non-standard values', () => {
    expect(snapPageSize(7.123, 9.456, 'in')).toEqual({ width: 7.12, height: 9.46 })
  })
})

describe('presetToCustom', () => {
  it('converts avery5160 preset to custom dimensions in inches', () => {
    const result = presetToCustom('avery5160', 'in')
    expect(result.pageWidth).toBe(8.5)
    expect(result.pageHeight).toBe(11)
    expect(result.unit).toBe('in')
    expect(result.columns).toBe(3)
    expect(result.rows).toBe(10)
  })

  it('converts A4 preset to custom dimensions in mm', () => {
    const result = presetToCustom('averyl7160', 'mm')
    expect(result.pageWidth).toBe(210)
    expect(result.pageHeight).toBe(297)
    expect(result.unit).toBe('mm')
  })
})

describe('pageSizeKey', () => {
  it('names a standard sheet within the tolerance, in its own unit', () => {
    expect(pageSizeKey(8.5, 11, 'in', 0.01)).toBe('letter')
    expect(pageSizeKey(209, 298, 'mm', 2)).toBe('a4')
    expect(pageSizeKey(209, 298, 'mm', 0.1)).toBeNull()
  })

  it('does not match a sheet measured in another unit', () => {
    expect(pageSizeKey(210, 297, 'in', 2)).toBeNull()
    expect(pageSizeKey(8.5, 11, 'mm', 2)).toBeNull()
  })
})

describe('labelGeometry', () => {
  it('reads a preset', () => {
    expect(labelGeometry('avery5160', false, null)).toEqual({
      label_width: 189,
      label_height: 72,
      label_margin_x: 7.2,
      label_margin_y: 8,
      card_dividers: false,
    })
  })

  it('knows a card sheet, and a custom template made from one', () => {
    expect(labelGeometry('cards-letter', false, null).card_dividers).toBe(true)
    const custom = presetToCustom('cards-letter', 'in')
    expect(labelGeometry(null, true, custom).card_dividers).toBe(true)
    expect(labelGeometry(null, true, presetToCustom('sticky-letter', 'in')).card_dividers).toBe(
      false
    )
  })

  it('converts a custom template like the PDF request does', () => {
    const custom = {
      pageWidth: 8.5,
      pageHeight: 11,
      unit: 'in' as const,
      marginLeft: 0.5,
      marginTop: 0.5,
      columns: 3,
      rows: 10,
      horizontalGap: 0.125,
      verticalGap: 0,
      labelWidth: 2.625,
      labelHeight: 1,
    }
    expect(labelGeometry(null, true, custom)).toEqual({
      label_width: 189,
      label_height: 72,
      label_margin_x: 7.2,
      label_margin_y: 7.2,
      card_dividers: false,
    })
  })
})
