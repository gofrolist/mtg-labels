import { describe, expect, it } from 'vitest'
import { heightProblems, layoutMinHeight, tailedLetters } from '../minHeight'
import { fontMetrics } from '../fonts'
import { classicLayout } from '../classic'
import { iconBlock, layoutOf, textBlock } from '../../../components/LabelLayoutEditor/testLayouts'

// Layouts drawn on a 100 × 100 pt label (layoutOf).
const metrics = fontMetrics('EBGaramondBold')
const lineOf = (size: number) => (metrics.ascent - metrics.descent) * size
// Ink starts at cap height, this far below the line box's top.
const inkTopOf = (size: number) => (metrics.ascent - metrics.capHeight) * size
const text = (overrides: Parameters<typeof textBlock>[0]) =>
  textBlock({ font: 'EBGaramondBold', size: 11, overflow: 'truncate', ...overrides })
const ids = (layout: ReturnType<typeof layoutOf>, height: number) =>
  heightProblems(layout, 100, height).map(p => p.blocks.map(b => b.id))

describe('label layout minimum height', () => {
  it('is where a top-pinned line reaches the bottom edge', () => {
    const layout = layoutOf([text({ id: 'name', y: 10, h: 20 })])
    expect(layoutMinHeight(layout, 100)).toBeCloseTo(10 + lineOf(11), 9)
  })

  it('counts the template margins the layout follows', () => {
    const top = layoutOf([text({ id: 'name', y: 10, h: 20 })])
    expect(layoutMinHeight(top, 100, [8, 9])).toBeCloseTo(13 + lineOf(11), 9)
    const bottom = layoutOf([text({ id: 'code', y: 70, h: 30, pinY: 'bottom' })])
    expect(layoutMinHeight(bottom, 100, [8, 9])).toBe(layoutMinHeight(bottom, 100))
  })

  it('follows a bottom-pinned line up to the top edge', () => {
    // 80 pt from the top of a 100 pt label: 20 pt above the bottom, wherever that is.
    const layout = layoutOf([text({ id: 'code', y: 70, h: 30, pinY: 'bottom', valign: 'bottom' })])
    expect(layoutMinHeight(layout, 100)).toBeCloseTo(lineOf(11) - inkTopOf(11), 9)
  })

  it('keeps a line in a stretching box inside both edges', () => {
    // Centred in a box 10 pt below the top and 10 pt above the bottom: centred on the label.
    const layout = layoutOf([text({ id: 'name', y: 10, h: 80, pinY: 'stretch', valign: 'middle' })])
    const half = lineOf(11) / 2
    expect(layoutMinHeight(layout, 100)).toBeCloseTo(2 * Math.max(half - inkTopOf(11), half), 9)
  })

  it('counts a block that fits its text to the box at its minimum size', () => {
    const layout = layoutOf([text({ id: 'name', y: 10, h: 20, overflow: 'fit', minSize: 4 })])
    expect(layoutMinHeight(layout, 100)).toBeCloseTo(10 + lineOf(4), 9)
  })

  it('ends capitals at the baseline', () => {
    const layout = layoutOf([text({ id: 'letter', text: '{letter}', y: 10, h: 20 })])
    expect(layoutMinHeight(layout, 100)).toBeCloseTo(10 + metrics.ascent * 11, 9)
  })

  it('leaves room for the tails of J and Q where they can print', () => {
    const block = (field: string) => layoutOf([text({ id: 'a', text: field, y: 10, h: 20 })])
    const withTail = 10 + (metrics.ascent + 0.248) * 11 // EB Garamond Bold's Q
    expect(layoutMinHeight(block('{code}'), 100)).toBeCloseTo(withTail, 9)
    expect(layoutMinHeight(block('Q'), 100)).toBeCloseTo(withTail, 9)
    expect(layoutMinHeight(block('{rarity_code}'), 100)).toBeCloseTo(10 + metrics.ascent * 11, 9)
    // A divider letter is known when printing, so it is told apart.
    const letters = tailedLetters(block('{letter}'), 100)
    expect(letters?.letters).toEqual(['J', 'Q'])
    expect(letters?.minHeight).toBeCloseTo(withTail, 9)
    expect(tailedLetters(block('{name}'), 100)).toBeNull()
  })

  it('needs no room for tails that shrink to fit', () => {
    for (const field of ['{code}', '{letter}']) {
      const layout = layoutOf([text({ id: 'a', text: field, y: 10, h: 20, overflow: 'shrink' })])
      expect(layoutMinHeight(layout, 100)).toBeCloseTo(10 + metrics.ascent * 11, 9)
      expect(tailedLetters(layout, 100)).toBeNull()
    }
  })

  it('names only the letters that hang below the baseline in their font', () => {
    const layout = layoutOf([
      text({ id: 'a', text: '{letter}', y: 10, h: 20, font: 'OswaldRegular' }),
    ])
    expect(tailedLetters(layout, 100)?.letters).toEqual(['Q'])
  })

  it('keeps a top-pinned line clear of a bottom-pinned one', () => {
    const name = text({ id: 'name', y: 10, h: 30 })
    const code = text({ id: 'code', y: 60, h: 30, pinY: 'bottom' })
    const layout = layoutOf([name, code])
    // name's ink ends at 10 + line; code's starts at (h - 40) + inkTop.
    const need = 10 + lineOf(11) + 40 - inkTopOf(11)
    expect(layoutMinHeight(layout, 100)).toBeCloseTo(need, 9)
    expect(ids(layout, need)).toEqual([])
    expect(ids(layout, need - 1)).toEqual([['name', 'code']])
  })

  it('ignores lines that never print together, side by side or both pinned to the top', () => {
    const name = text({
      id: 'name',
      y: 10,
      h: 30,
      showWhen: [{ field: 'card_type', present: false }],
    })
    const type = text({
      id: 'type',
      y: 60,
      h: 30,
      pinY: 'bottom',
      showWhen: [{ field: 'card_type', present: true }],
    })
    const right = text({ id: 'right', x: 70, w: 20, y: 60, h: 30, pinY: 'bottom' })
    const under = text({ id: 'under', y: 45, h: 10 })
    const layout = layoutOf([name, type, right, under])
    // Only `under` and `type` print together, stacked, and move closer as the label shrinks.
    expect(ids(layout, 30).filter(p => p.length > 1)).toEqual([['under', 'type']])
  })

  it('is where the date of a copy of Classic reaches the bottom edge', () => {
    const copy = classicLayout({
      label_width: 189,
      label_height: 72,
      label_margin_x: 7.2,
      label_margin_y: 8,
    })
    const date = copy.blocks.find(b => b.id === 'subtitle')!
    expect(layoutMinHeight(copy, 180)).toBeCloseTo(date.y + date.h, 9)
  })

  it('is 0 for a layout without text', () => {
    expect(layoutMinHeight(layoutOf([iconBlock({ id: 'icon' })]), 100)).toBe(0)
  })
})
