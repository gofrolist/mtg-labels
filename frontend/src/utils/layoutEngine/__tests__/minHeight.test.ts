import { describe, expect, it } from 'vitest'
import { blocksTooTall, layoutMinHeight, textBlockMinHeight } from '../minHeight'
import { fontMetrics } from '../fonts'
import { iconBlock, layoutOf, textBlock } from '../../../components/LabelLayoutEditor/testLayouts'

// A line fits a box up to 2% shorter than it.
const lineOf = (size: number) => {
  const metrics = fontMetrics('EBGaramondBold')
  return ((metrics.ascent - metrics.descent) * size) / 1.02
}
const name = textBlock({
  id: 'name',
  text: '{short_name}',
  font: 'EBGaramondBold',
  h: 0.25,
  size: 11,
  minSize: 4,
})

describe('label layout minimum height', () => {
  it('is the height below which a line of the text no longer fits its box', () => {
    expect(textBlockMinHeight(name)).toBeCloseTo(lineOf(11) / 0.25, 9)
  })

  it('counts a block that fits its text to the box at its minimum size', () => {
    expect(textBlockMinHeight({ ...name, overflow: 'fit' })).toBeCloseTo(lineOf(4) / 0.25, 9)
  })

  it('leaves out blocks that hide text that does not fit', () => {
    expect(textBlockMinHeight({ ...name, overflow: 'hide' })).toBeNull()
  })

  it('is set by the block whose text needs the tallest label', () => {
    const letter = { ...name, id: 'letter', text: '{letter}', size: 36, overflow: 'hide' as const }
    const date = textBlock({ id: 'date', text: '{code}', h: 0.1, size: 10, font: 'EBGaramondBold' })
    const layout = layoutOf([name, date, letter, iconBlock({ id: 'icon', source: 'set_symbol' })])
    expect(layoutMinHeight(layout)).toBeCloseTo(lineOf(10) / 0.1, 9)
    expect(blocksTooTall(layout, lineOf(10) / 0.1).map(b => b.id)).toEqual([])
    expect(blocksTooTall(layout, lineOf(11) / 0.25).map(b => b.id)).toEqual(['date'])
    expect(blocksTooTall(layout, 20).map(b => b.id)).toEqual(['name', 'date'])
  })

  it('does not count a box a hair shorter than its line', () => {
    const exact = (lineOf(11) * 1.02) / 43.2
    expect(blocksTooTall(layoutOf([{ ...name, h: exact * 0.995 }]), 43.2)).toEqual([])
    expect(blocksTooTall(layoutOf([{ ...name, h: exact * 0.97 }]), 43.2)).toHaveLength(1)
  })

  it('is 0 for a layout with nothing to bound it', () => {
    expect(layoutMinHeight(layoutOf([iconBlock({ id: 'icon', source: 'set_symbol' })]))).toBe(0)
  })
})
