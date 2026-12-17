import { describe, expect, it } from 'vitest'
import { formatDate, parseTemplate, resolveTemplate } from '../template'

describe('parseTemplate', () => {
  it('splits literals and tokens', () => {
    expect(parseTemplate('{code} - {released:MMM yyyy}')).toEqual([
      { field: 'code', fmt: null },
      ' - ',
      { field: 'released', fmt: 'MMM yyyy' },
    ])
  })

  it.each([
    ['{nope}', 'Unknown field {nope}'],
    ['{set_symbol}', 'Unknown field {set_symbol}'],
    ['{code:yyyy}', '{code} takes no format'],
    ['{released:' + 'y'.repeat(21) + '}', 'Date format too long'],
    ['a } b', "Unmatched brace in 'a } b'"],
    ['{code', "Unmatched brace in '{code'"],
    ["it's }", `Unmatched brace in "it's }"`],
    ['"} \'', "Unmatched brace in '\"} \\''"],
    ['a\\}', "Unmatched brace in 'a\\\\}'"],
    ['{Code}', "Unmatched brace in '{Code}'"],
  ])('rejects %s', (template, message) => {
    expect(() => parseTemplate(template)).toThrow(message)
  })
})

describe('formatDate', () => {
  it.each([
    ['MMMM yyyy', 'September 2024'],
    ['MMM yy', 'Sep 24'],
    ['dd.MM.yyyy', '05.09.2024'],
    ['yyyy', '2024'],
  ])('%s', (fmt, expected) => {
    expect(formatDate('2024-09-05', fmt)).toBe(expected)
  })

  it('keeps an unparsable date as it is', () => {
    expect(formatDate('1993', 'MMMM yyyy')).toBe('1993')
  })

  it('reads dates like Python strptime', () => {
    expect(formatDate('2024-9-5', 'dd.MM.yyyy')).toBe('05.09.2024')
    expect(formatDate('2024-02-30', 'yyyy')).toBe('2024-02-30')
    expect(formatDate('2024-02-29', 'dd')).toBe('29')
    expect(formatDate('2023-02-29', 'dd')).toBe('2023-02-29')
    expect(formatDate('2024-09-05\n', 'yyyy')).toBe('2024-09-05\n')
    expect(formatDate('2024-09-5 ', 'yyyy')).toBe('2024-09-5 ')
    expect(formatDate('0000-01-01', 'yyyy')).toBe('0000-01-01')
    expect(formatDate('0099-01-01', 'yy yyyy')).toBe('99 0099')
  })

  it('formats with an empty format as empty', () => {
    expect(formatDate('2024-09-05', '')).toBe('')
  })
})

describe('resolveTemplate', () => {
  it('fills tokens, defaulting the date format', () => {
    const parts = parseTemplate('{code} - {released}')
    expect(resolveTemplate(parts, { code: 'DSK', released: '2024-09-27' })).toBe(
      'DSK - September 2024'
    )
  })

  it('is null when every token is empty', () => {
    expect(resolveTemplate(parseTemplate('{rarity} ({rarity_code})'), {})).toBeNull()
  })

  it('prints literal-only text', () => {
    expect(resolveTemplate(parseTemplate('Hello'), {})).toBe('Hello')
  })

  it('cuts to the limit in code points', () => {
    expect(resolveTemplate(parseTemplate('😀😀😀{code}'), { code: 'AB' }, 4)).toBe('😀😀😀A')
  })
})
