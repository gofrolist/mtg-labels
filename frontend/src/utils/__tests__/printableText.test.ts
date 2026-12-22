import { describe, it, expect } from 'vitest'
import { BUILT_IN_SET_NAMES } from '../../constants/setNames'
import { canPrintOnLabels } from '../printableText'

describe('canPrintOnLabels', () => {
  it.each(['', 'CMDR Star Trek', 'Æther – Łódź’s', 'Звёздный путь', 'Ελλάδα'])(
    'prints %j',
    text => {
      expect(canPrintOnLabels(text)).toBe(true)
    }
  )

  it.each(['日本語セット', '中文', '한국어', 'My 🎴 set', 'x\u{10FFFF}'])(
    'does not print %j',
    text => {
      expect(canPrintOnLabels(text)).toBe(false)
    }
  )

  it('prints every built-in name', () => {
    expect([...BUILT_IN_SET_NAMES.values()].filter(name => !canPrintOnLabels(name))).toEqual([])
  })
})
