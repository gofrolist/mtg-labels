import { describe, it, expect } from 'vitest'
import {
  isAlphabetSelection,
  isCustomTemplateDimensions,
  isNumberRecord,
  isOneOf,
  isSavedCustomTemplate,
  isStringArray,
} from '../guards'
import type { CustomTemplateDimensions } from '../../types'

const dims: CustomTemplateDimensions = {
  pageWidth: 8.5,
  pageHeight: 11,
  unit: 'in',
  marginLeft: 0.2,
  marginTop: 0.5,
  columns: 3,
  rows: 10,
  horizontalGap: 0.1,
  verticalGap: 0,
  labelWidth: 2.6,
  labelHeight: 1,
}

describe('guards', () => {
  it('isStringArray', () => {
    expect(isStringArray(['a', 'b'])).toBe(true)
    expect(isStringArray([])).toBe(true)
    expect(isStringArray(['a', 1])).toBe(false)
    expect(isStringArray('a')).toBe(false)
  })

  it('isNumberRecord rejects arrays, null and non-finite values', () => {
    expect(isNumberRecord({ a: 1 })).toBe(true)
    expect(isNumberRecord({ a: '1' })).toBe(false)
    expect(isNumberRecord({ a: Number.NaN })).toBe(false)
    expect(isNumberRecord([1])).toBe(false)
    expect(isNumberRecord(null)).toBe(false)
  })

  it('isOneOf', () => {
    expect(isOneOf('mm', ['in', 'mm', 'cm'])).toBe(true)
    expect(isOneOf('px', ['in', 'mm', 'cm'])).toBe(false)
    expect(isOneOf(1, ['in'])).toBe(false)
  })

  it('isCustomTemplateDimensions requires every numeric field and a known unit', () => {
    expect(isCustomTemplateDimensions(dims)).toBe(true)
    expect(isCustomTemplateDimensions({ ...dims, unit: 'px' })).toBe(false)
    expect(isCustomTemplateDimensions({ ...dims, rows: '10' })).toBe(false)
    const missing: Partial<CustomTemplateDimensions> = { ...dims }
    delete missing.labelHeight
    expect(isCustomTemplateDimensions(missing)).toBe(false)
  })

  it('isSavedCustomTemplate', () => {
    expect(isSavedCustomTemplate({ id: 'x', name: 'Mine', template: dims })).toBe(true)
    expect(isSavedCustomTemplate({ id: 'x', name: 'Mine', template: {} })).toBe(false)
    expect(isSavedCustomTemplate({ id: 1, name: 'Mine', template: dims })).toBe(false)
  })

  it('isAlphabetSelection', () => {
    expect(isAlphabetSelection({ mode: 'custom', customInput: 'A-F' })).toBe(true)
    expect(isAlphabetSelection({ mode: 'some', customInput: '' })).toBe(false)
    expect(isAlphabetSelection({ mode: 'off' })).toBe(false)
  })
})
