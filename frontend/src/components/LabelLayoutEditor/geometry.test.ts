import { describe, expect, it } from 'vitest'
import {
  alignFrames,
  clampFrame,
  distributeFrames,
  frameAt,
  frameFromRect,
  MIN_SIDE,
  newBlockId,
  pointIn,
  sameFrame,
} from './geometry'

describe('clampFrame', () => {
  it('keeps a frame inside the label', () => {
    expect(clampFrame({ x: 0.95, y: -0.2, w: 0.1, h: 0.3 })).toEqual({
      x: 0.9,
      y: 0,
      w: 0.1,
      h: 0.3,
    })
  })

  it('keeps sides between MIN_SIDE and the whole label', () => {
    expect(clampFrame({ x: 0, y: 0, w: 0.001, h: 3 })).toEqual({ x: 0, y: 0, w: MIN_SIDE, h: 1 })
  })

  it('rounds to 4 places', () => {
    expect(clampFrame({ x: 0.123456, y: 0.5, w: 0.333333, h: 0.25 })).toEqual({
      x: 0.1235,
      y: 0.5,
      w: 0.3333,
      h: 0.25,
    })
  })

  it('treats a non-number as the lowest value', () => {
    expect(clampFrame({ x: NaN, y: Infinity, w: NaN, h: 0.5 })).toEqual({
      x: 0,
      y: 0,
      w: MIN_SIDE,
      h: 0.5,
    })
  })

  it('never lets x + w pass 1 by more than the backend tolerance', () => {
    for (const x of [0.12345, 0.87655, 0.5, 0.99999]) {
      for (const w of [0.12345, 0.87655, 0.5, 0.99999]) {
        const f = clampFrame({ x, y: 0, w, h: 0.5 })
        expect(f.x + f.w).toBeLessThanOrEqual(1 + 1e-6)
        expect(f.x).toBeLessThan(1)
      }
    }
  })
})

describe('frames from the DOM', () => {
  const label = { left: 100, top: 50, width: 200, height: 100 }

  it('converts a client rect to label fractions', () => {
    const frame = frameFromRect({ left: 150, top: 75, width: 100, height: 25 }, label)
    expect(frame).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.25 })
  })

  it('converts a client point, clamped to the label', () => {
    expect(pointIn(200, 100, label)).toEqual({ x: 0.5, y: 0.5 })
    expect(pointIn(0, 1000, label)).toEqual({ x: 0, y: 1 })
  })

  it('centres a new frame on a point', () => {
    expect(frameAt({ x: 0.5, y: 0.5 }, 0.2, 0.4)).toEqual({ x: 0.4, y: 0.3, w: 0.2, h: 0.4 })
    expect(frameAt({ x: 0, y: 1 }, 0.2, 0.4)).toEqual({ x: 0, y: 0.6, w: 0.2, h: 0.4 })
  })

  it('compares frames by value', () => {
    expect(sameFrame({ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 })).toBe(true)
    expect(sameFrame({ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 0.5 })).toBe(false)
  })
})

describe('alignFrames', () => {
  const a = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }
  const b = { x: 0.5, y: 0.4, w: 0.3, h: 0.4 }

  it('aligns one frame to the label', () => {
    expect(alignFrames([a], 'right')).toEqual([{ ...a, x: 0.8 }])
    expect(alignFrames([a], 'middle')).toEqual([{ ...a, y: 0.4 }])
  })

  it('aligns several frames to their joint bounds', () => {
    expect(alignFrames([a, b], 'left')).toEqual([a, { ...b, x: 0.1 }])
    expect(alignFrames([a, b], 'right')).toEqual([{ ...a, x: 0.6 }, b])
    expect(alignFrames([a, b], 'center')).toEqual([
      { ...a, x: 0.35 },
      { ...b, x: 0.3 },
    ])
    expect(alignFrames([a, b], 'top')).toEqual([a, { ...b, y: 0.1 }])
    expect(alignFrames([a, b], 'bottom')).toEqual([{ ...a, y: 0.6 }, b])
    expect(alignFrames([a, b], 'middle')).toEqual([
      { ...a, y: 0.35 },
      { ...b, y: 0.25 },
    ])
  })
})

describe('distributeFrames', () => {
  it('spaces frames evenly between the outer two, keeping their order', () => {
    const frames = [
      { x: 0.8, y: 0, w: 0.1, h: 0.1 },
      { x: 0, y: 0, w: 0.1, h: 0.1 },
      { x: 0.5, y: 0, w: 0.1, h: 0.1 },
    ]
    expect(distributeFrames(frames, 'x').map(f => f.x)).toEqual([0.8, 0, 0.4])
  })

  it('leaves fewer than three frames alone', () => {
    const frames = [
      { x: 0, y: 0, w: 0.1, h: 0.1 },
      { x: 0.5, y: 0.7, w: 0.1, h: 0.1 },
    ]
    expect(distributeFrames(frames, 'y')).toBe(frames)
  })
})

describe('newBlockId', () => {
  it('makes a short id no other block has', () => {
    const taken = ['b-1', 'b-2']
    const id = newBlockId(taken)
    expect(taken).not.toContain(id)
    expect(id.length).toBeLessThanOrEqual(40)
    expect(id).toMatch(/^b-[0-9a-f]{8}$/)
  })
})
