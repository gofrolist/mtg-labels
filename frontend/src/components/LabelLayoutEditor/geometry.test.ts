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

// A 100 × 100 pt label: points read as percent of it.
const L = { width: 100, height: 100 }

describe('clampFrame', () => {
  it('keeps a frame inside the label', () => {
    expect(clampFrame({ x: 95, y: -20, w: 10, h: 30 }, L)).toEqual({ x: 90, y: 0, w: 10, h: 30 })
  })

  it('keeps sides between MIN_SIDE and the whole label', () => {
    expect(clampFrame({ x: 0, y: 0, w: 0.1, h: 300 }, L)).toEqual({
      x: 0,
      y: 0,
      w: MIN_SIDE,
      h: 100,
    })
  })

  it('rounds to 0.01 pt', () => {
    expect(clampFrame({ x: 12.3456, y: 50, w: 33.3333, h: 25 }, L)).toEqual({
      x: 12.35,
      y: 50,
      w: 33.33,
      h: 25,
    })
  })

  it('treats a non-number as the lowest value', () => {
    expect(clampFrame({ x: NaN, y: Infinity, w: NaN, h: 50 }, L)).toEqual({
      x: 0,
      y: 0,
      w: MIN_SIDE,
      h: 50,
    })
  })

  it('never lets x + w pass the label width by more than the backend tolerance', () => {
    const label = { width: 189.36, height: 43.2 }
    for (const x of [12.345, 176.555, 94.68, 189.359]) {
      for (const w of [12.345, 176.555, 94.68, 189.359]) {
        const f = clampFrame({ x, y: 0, w, h: 20 }, label)
        expect(f.x + f.w).toBeLessThanOrEqual(label.width * (1 + 1e-6))
        expect(f.x).toBeLessThan(label.width)
      }
    }
  })
})

describe('frames from the DOM', () => {
  // The 100 × 100 pt label drawn 200 × 100 px on screen.
  const onScreen = { left: 100, top: 50, width: 200, height: 100 }

  it('converts a client rect to points on the label', () => {
    const frame = frameFromRect({ left: 150, top: 75, width: 100, height: 25 }, onScreen, L)
    expect(frame).toEqual({ x: 25, y: 25, w: 50, h: 25 })
  })

  it('converts a client point, clamped to the label', () => {
    expect(pointIn(200, 100, onScreen, L)).toEqual({ x: 50, y: 50 })
    expect(pointIn(0, 1000, onScreen, L)).toEqual({ x: 0, y: 100 })
  })

  it('centres a new frame on a point', () => {
    expect(frameAt({ x: 50, y: 50 }, 20, 40, L)).toEqual({ x: 40, y: 30, w: 20, h: 40 })
    expect(frameAt({ x: 0, y: 100 }, 20, 40, L)).toEqual({ x: 0, y: 60, w: 20, h: 40 })
  })

  it('compares frames by value', () => {
    expect(sameFrame({ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 })).toBe(true)
    expect(sameFrame({ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 0.5 })).toBe(false)
  })
})

describe('alignFrames', () => {
  const a = { x: 10, y: 10, w: 20, h: 20 }
  const b = { x: 50, y: 40, w: 30, h: 40 }

  it('aligns one frame to the label', () => {
    expect(alignFrames([a], 'right', L)).toEqual([{ ...a, x: 80 }])
    expect(alignFrames([a], 'middle', L)).toEqual([{ ...a, y: 40 }])
  })

  it('aligns several frames to their joint bounds', () => {
    expect(alignFrames([a, b], 'left', L)).toEqual([a, { ...b, x: 10 }])
    expect(alignFrames([a, b], 'right', L)).toEqual([{ ...a, x: 60 }, b])
    expect(alignFrames([a, b], 'center', L)).toEqual([
      { ...a, x: 35 },
      { ...b, x: 30 },
    ])
    expect(alignFrames([a, b], 'top', L)).toEqual([a, { ...b, y: 10 }])
    expect(alignFrames([a, b], 'bottom', L)).toEqual([{ ...a, y: 60 }, b])
    expect(alignFrames([a, b], 'middle', L)).toEqual([
      { ...a, y: 35 },
      { ...b, y: 25 },
    ])
  })
})

describe('distributeFrames', () => {
  it('spaces frames evenly between the outer two, keeping their order', () => {
    const frames = [
      { x: 80, y: 0, w: 10, h: 10 },
      { x: 0, y: 0, w: 10, h: 10 },
      { x: 50, y: 0, w: 10, h: 10 },
    ]
    expect(distributeFrames(frames, 'x', L).map(f => f.x)).toEqual([80, 0, 40])
  })

  it('leaves fewer than three frames alone', () => {
    const frames = [
      { x: 0, y: 0, w: 10, h: 10 },
      { x: 50, y: 70, w: 10, h: 10 },
    ]
    expect(distributeFrames(frames, 'y', L)).toBe(frames)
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
