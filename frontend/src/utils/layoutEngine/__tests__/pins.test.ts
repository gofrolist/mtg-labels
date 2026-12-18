import { describe, expect, it } from 'vitest'
import { fitLayout } from '../fitLayout'
import { guessPins, resolveBox } from '../pins'
import { planLabel } from '../planner'
import { iconBlock, layoutOf, textBlock } from '../../../components/LabelLayoutEditor/testLayouts'
import type { PinX, PinY } from '../../../types/labelLayout'

// Drawn at x 20-60, y 10-30 on 100 × 100; resolved on 160 × 80 (60 wider, 20 shorter).
const at = (pinX: PinX, pinY: PinY) => {
  const layout = layoutOf([iconBlock({ x: 20, y: 10, w: 40, h: 20, pinX, pinY })])
  return resolveBox(layout.blocks[0], layout, 160, 80)
}

describe('resolveBox', () => {
  it('keeps the distance from the pinned edges', () => {
    expect(at('left', 'top')).toEqual({ x: 20, y: 10, w: 40, h: 20 })
    expect(at('right', 'bottom')).toEqual({ x: 80, y: 0, w: 40, h: 10 }) // cut at the top
    expect(at('center', 'middle')).toEqual({ x: 50, y: 0, w: 40, h: 20 })
    expect(at('stretch', 'top')).toEqual({ x: 20, y: 10, w: 100, h: 20 })
  })

  it('gives nothing when a block is left with no room', () => {
    expect(at('left', 'stretch')).toBeNull() // 20 tall, 20 shorter
    const layout = layoutOf([iconBlock({ x: 80, w: 20 })])
    expect(resolveBox(layout.blocks[0], layout, 60, 100)).toBeNull()
  })
})

describe('guessPins', () => {
  it('stretches a box wider than half the label, otherwise pins it to the nearer edge', () => {
    expect(guessPins({ x: 0, y: 0, w: 60, h: 10 }, 100, 100)).toEqual({
      pinX: 'stretch',
      pinY: 'top',
    })
    expect(guessPins({ x: 80, y: 80, w: 20, h: 20 }, 100, 100)).toEqual({
      pinX: 'right',
      pinY: 'bottom',
    })
    expect(guessPins({ x: 40, y: 0, w: 20, h: 100 }, 100, 100)).toEqual({
      pinX: 'center',
      pinY: 'stretch',
    })
  })

  it('pins a row to the top unless it is clearly nearer the bottom', () => {
    // Classic's date row on Avery 5160: as far from the top as from the bottom.
    expect(guessPins({ x: 7, y: 26, w: 140, h: 20 }, 189, 72).pinY).toBe('top')
    expect(guessPins({ x: 7, y: 28, w: 140, h: 20 }, 189, 72).pinY).toBe('top')
    expect(guessPins({ x: 7, y: 40, w: 140, h: 20 }, 189, 72).pinY).toBe('bottom')
  })
})

describe('fitLayout', () => {
  it('redraws a layout on another label, dropping blocks with no room there', () => {
    const layout = layoutOf([
      iconBlock({ id: 'kept', x: 80, w: 20, pinX: 'right' }),
      iconBlock({ id: 'gone', x: 80, w: 20 }),
    ])
    const fitted = fitLayout(layout, 60, 100)
    expect(fitted).toMatchObject({ width: 60, height: 100 })
    expect(fitted.blocks.map(b => [b.id, b.x])).toEqual([['kept', 40]])
    expect(fitLayout(layout, 100, 100)).toBe(layout)
  })

  it.each([
    { y: 0, h: 65, valign: 'bottom' },
    { y: 0, h: 65, valign: 'middle' },
    { y: 0, h: 65, valign: 'top' },
    { y: 35, h: 65, valign: 'top', pinY: 'bottom' },
  ] as const)('keeps the text where it prints when it cuts its box: %j', overrides => {
    const layout = layoutOf([
      textBlock({ text: 'A', x: 0, w: 100, size: 20, overflow: 'hide', ...overrides }),
    ])
    const fitted = fitLayout(layout, 100, 60)
    const [block] = fitted.blocks
    expect(block.y).toBeGreaterThanOrEqual(0)
    expect(block.y + block.h).toBeLessThanOrEqual(60 + 1e-9)
    const baseline = (l: typeof layout) => {
      const [op] = planLabel(l, 100, 60, {}, {})
      if (op.kind !== 'text') throw new Error('expected text')
      return op.baseline
    }
    expect(baseline(fitted)).toBeCloseTo(baseline(layout), 9)
  })
})
