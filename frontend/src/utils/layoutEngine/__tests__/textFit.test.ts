import { describe, expect, it } from 'vitest'
import { stringWidth } from '../fonts'
import { fitText, truncate, wrapLines } from '../textFit'

describe('stringWidth', () => {
  it('sums the advance widths like ReportLab', () => {
    expect(stringWidth('Duskmourn: House of Horror', 'EBGaramondBold', 11)).toBeCloseTo(138.611, 9)
  })

  it('measures code points missing from the table with the default width', () => {
    // 656.25 each. (The brief used 'Ж日😀' = 22.7246, but Ж is in Inter and outside the
    // exported Latin table, so the table cannot reproduce it.)
    expect(stringWidth('日😀', 'InterRegular', 10)).toBeCloseTo(13.125, 9)
  })
})

describe('truncate', () => {
  it('keeps the longest prefix that fits with the ellipsis', () => {
    expect(truncate('Duskmourn: House of Horror', 'EBGaramondBold', 11, 80)).toBe('Duskmourn: H...')
  })

  it('returns the ellipsis alone when nothing fits', () => {
    expect(truncate('W', 'EBGaramondBold', 20, 5)).toBe('...')
  })

  it('returns an empty string whole', () => {
    expect(truncate('', 'EBGaramondBold', 14, 1)).toBe('')
  })

  it('cuts by code point, not UTF-16 unit', () => {
    expect(truncate('a😀bcdefghij', 'InterRegular', 10, 30)).toBe('a😀b...')
  })
})

describe('wrapLines', () => {
  it('wraps greedily on whitespace', () => {
    expect(wrapLines('Secrets of Strixhaven', 'SourceSansProRegular', 10, 50)).toEqual([
      'Secrets of',
      'Strixhaven',
    ])
  })

  it('returns one empty line for an empty text', () => {
    expect(wrapLines('', 'EBGaramondBold', 14, 1)).toEqual([''])
  })

  it('splits on Python whitespace and keeps astral characters whole', () => {
    expect(wrapLines('a😀b  c\u3000d', 'InterRegular', 10, 15)).toEqual(['a😀b', 'c d'])
  })
})

describe('fitText', () => {
  it('takes the first fallback that fits at size', () => {
    const fitted = fitText(
      ['Duskmourn: House of Horror', 'Duskmourn'],
      'EBGaramondBold',
      14,
      6,
      'shrink',
      1.2,
      100,
      30
    )
    expect(fitted.lines).toEqual(['Duskmourn'])
    expect(fitted.size).toBe(14)
    expect(fitted.widths[0]).toBeCloseTo(70.896, 9)
  })

  it('shrinks in 0.5 pt steps', () => {
    const fitted = fitText(
      ['Duskmourn: House of Horror'],
      'EBGaramondBold',
      14,
      6,
      'shrink',
      1.2,
      100,
      30
    )
    expect(fitted).toMatchObject({ lines: ['Duskmourn: House of Horror'], size: 7.5 })
  })

  it('fits to the box', () => {
    expect(fitText(['R'], 'OswaldRegular', 10, 4, 'fit', 1.2, 30, 40)).toMatchObject({
      lines: ['R'],
      size: 26.5,
    })
  })

  it('wraps and marks the cut', () => {
    expect(
      fitText(
        ['Secrets of Strixhaven Mystical Archive'],
        'SourceSansProRegular',
        10,
        4,
        'wrap',
        1.2,
        60,
        25
      ).lines
    ).toEqual(['Secrets of', 'Strixhaven...'])
  })

  it('hides what does not fit', () => {
    expect(fitText(['WW'], 'EBGaramondBold', 20, 4, 'hide', 1.2, 10, 30).lines).toEqual([])
  })

  it('truncates at the given size', () => {
    const fitted = fitText(
      ['Duskmourn: House of Horror'],
      'EBGaramondBold',
      14,
      6,
      'truncate',
      1.2,
      60,
      30
    )
    expect(fitted).toMatchObject({ lines: ['Duskmo...'], size: 14 })
    expect(fitted.widths[0]).toBeCloseTo(59.836, 9)
  })

  it('truncates the last candidate at the minimum size when shrinking is not enough', () => {
    const fitted = fitText(
      ['Duskmourn: House of Horror'],
      'EBGaramondBold',
      14,
      6,
      'shrink',
      1.2,
      10,
      30
    )
    expect(fitted).toMatchObject({ lines: ['D...'], size: 6 })
    expect(fitted.widths[0]).toBeCloseTo(9.042, 9)
  })

  it('cuts a single word wider than the box when wrapping', () => {
    const fitted = fitText(
      ['Supercalifragilistic Word'],
      'SourceSansProRegular',
      10,
      4,
      'wrap',
      1.2,
      30,
      25
    )
    expect(fitted.lines).toEqual(['Supe...', 'Word'])
    expect(fitted.widths[0]).toBeCloseTo(28.76, 9)
    expect(fitted.widths[1]).toBeCloseTo(22.3, 9)
  })

  it('keeps an empty candidate as one empty line', () => {
    const fitted = fitText(['', 'abc'], 'EBGaramondBold', 14, 6, 'shrink', 1.2, 10, 30)
    expect(fitted).toMatchObject({ lines: [''], size: 14, widths: [0] })
  })

  it('forces the ellipsis on the last line that fits the box', () => {
    const fitted = fitText(
      ['one two three four five six seven'],
      'SourceSansProRegular',
      10,
      4,
      'wrap',
      1.2,
      40,
      12
    )
    expect(fitted.lines).toEqual(['one tw...'])
    expect(fitted.widths[0]).toBeCloseTo(35.88, 9)
  })

  it('prints the ellipsis alone when truncating cannot fit', () => {
    const fitted = fitText(['WW'], 'EBGaramondBold', 20, 4, 'truncate', 1.2, 10, 30)
    expect(fitted.lines).toEqual(['...'])
    expect(fitted.widths[0]).toBeCloseTo(14.82, 9)
  })
})
