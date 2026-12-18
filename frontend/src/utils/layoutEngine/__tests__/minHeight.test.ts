import { describe, expect, it } from 'vitest'
import { heightProblems, layoutMinHeight } from '../minHeight'
import { fontMetrics } from '../fonts'
import { iconBlock, layoutOf, textBlock } from '../../../components/LabelLayoutEditor/testLayouts'

const metrics = fontMetrics('EBGaramondBold')
const lineOf = (size: number) => (metrics.ascent - metrics.descent) * size
// Ink starts at cap height, this far below the line box's top.
const inkTopOf = (size: number) => (metrics.ascent - metrics.capHeight) * size
const text = (overrides: Parameters<typeof textBlock>[0]) =>
  textBlock({ font: 'EBGaramondBold', size: 11, overflow: 'truncate', ...overrides })
const ids = (layout: ReturnType<typeof layoutOf>, height: number) =>
  heightProblems(layout, height).map(p => p.blocks.map(b => b.id))

describe('label layout minimum height', () => {
  it('lets a line spill past its box while it stays on the label', () => {
    // Top-aligned at 10% of the label: the line's bottom reaches the edge at line / 0.9.
    const layout = layoutOf([text({ id: 'name', y: 0.1, h: 0.2, valign: 'top' })])
    expect(layoutMinHeight(layout)).toBeCloseTo(lineOf(11) / 0.9, 9)
  })

  it('keeps a middle-aligned line inside both edges', () => {
    // Centred at 25%: the top edge binds, at (line / 2 - inkTop) / 0.25.
    const layout = layoutOf([text({ id: 'name', y: 0.15, h: 0.2, valign: 'middle' })])
    expect(layoutMinHeight(layout)).toBeCloseTo((lineOf(11) / 2 - inkTopOf(11)) / 0.25, 9)
  })

  it('keeps a bottom-aligned line below the top edge', () => {
    const layout = layoutOf([text({ id: 'name', y: 0.3, h: 0.2, valign: 'bottom' })])
    expect(layoutMinHeight(layout)).toBeCloseTo((lineOf(11) - inkTopOf(11)) / 0.5, 9)
  })

  it('counts a block that fits its text to the box at its minimum size', () => {
    const layout = layoutOf([text({ id: 'name', y: 0.1, h: 0.2, overflow: 'fit', minSize: 4 })])
    expect(layoutMinHeight(layout)).toBeCloseTo(lineOf(4) / 0.9, 9)
  })

  it('keeps stacked lines from running into each other', () => {
    const name = text({ id: 'name', y: 0.05, h: 0.3 })
    const code = text({ id: 'code', y: 0.4, h: 0.4 })
    const layout = layoutOf([name, code])
    // name's bottom (0.05h + line) stays above code's ink (0.4h + inkTop).
    const need = (lineOf(11) - inkTopOf(11)) / 0.35
    expect(layoutMinHeight(layout)).toBeCloseTo(need, 9)
    expect(ids(layout, need)).toEqual([])
    expect(ids(layout, need * 0.9)).toEqual([['name', 'code']])
  })

  it('leaves boxes side by side or overlapping to their design', () => {
    // A hair apart in height, as hand-drawn boxes on one row are.
    const name = text({ id: 'name', y: 0.1, h: 0.4, w: 0.5 })
    const type = text({ id: 'type', x: 0.3, y: 0.1001, h: 0.4 })
    const big = text({ id: 'letter', y: 0.3, h: 0.4, size: 30, overflow: 'hide' })
    expect(ids(layoutOf([name, type, big]), 30).filter(p => p.length > 1)).toEqual([])
  })

  it('ignores lines that never print together or side by side', () => {
    const name = text({
      id: 'name',
      y: 0.1,
      h: 0.4,
      showWhen: [{ field: 'card_type', present: false }],
    })
    const type = text({
      id: 'type',
      y: 0.5,
      h: 0.4,
      showWhen: [{ field: 'card_type', present: true }],
    })
    const right = text({ id: 'right', x: 0.7, w: 0.2, y: 0.5, h: 0.4 })
    const layout = layoutOf([name, type, right])
    expect(ids(layout, 20).filter(p => p.length > 1)).toEqual([])
  })

  it('is 0 for a layout without text', () => {
    expect(layoutMinHeight(layoutOf([iconBlock({ id: 'icon', source: 'set_symbol' })]))).toBe(0)
  })
})
