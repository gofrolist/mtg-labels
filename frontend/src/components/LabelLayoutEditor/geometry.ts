import type { Block } from '../../types/labelLayout'

/** A block's box in points on the label, origin top-left. */
export interface Frame {
  x: number
  y: number
  w: number
  h: number
}

export interface Point {
  x: number
  y: number
}

/** The label being edited (points). */
export interface Size {
  width: number
  height: number
}

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

interface RectLike {
  left: number
  top: number
  width: number
  height: number
}

/** The smallest side the editor gives a block (points). */
export const MIN_SIDE = 2
// Points are stored to 2 places.
const PRECISION = 100

function clamp(n: number, low: number, high: number): number {
  if (!Number.isFinite(n)) return low
  return Math.min(high, Math.max(low, n))
}

const round = (n: number) => Math.round(n * PRECISION) / PRECISION

/**
 * The frame moved and sized to fit the label: sides from MIN_SIDE to the label's, inside it,
 * rounded. x is clamped after rounding, so x + w stays within float error of the width.
 */
export function clampFrame(frame: Frame, label: Size): Frame {
  const w = clamp(round(frame.w), Math.min(MIN_SIDE, label.width), label.width)
  const h = clamp(round(frame.h), Math.min(MIN_SIDE, label.height), label.height)
  const x = clamp(round(frame.x), 0, label.width - w)
  const y = clamp(round(frame.y), 0, label.height - h)
  return { x, y, w, h }
}

export function frameOf(block: Block): Frame {
  return { x: block.x, y: block.y, w: block.w, h: block.h }
}

export function sameFrame(a: Frame, b: Frame): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
}

/** A w × h frame centred on `center`, kept inside the label. */
export function frameAt(center: Point, w: number, h: number, label: Size): Frame {
  return clampFrame({ x: center.x - w / 2, y: center.y - h / 2, w, h }, label)
}

/** An element's client rect as a frame on `label`, drawn at the client rect `onScreen`. */
export function frameFromRect(rect: RectLike, onScreen: RectLike, label: Size): Frame {
  const sx = label.width / onScreen.width
  const sy = label.height / onScreen.height
  return clampFrame(
    {
      x: (rect.left - onScreen.left) * sx,
      y: (rect.top - onScreen.top) * sy,
      w: rect.width * sx,
      h: rect.height * sy,
    },
    label
  )
}

/** A client point as a point on `label`, drawn at the client rect `onScreen`, kept on it. */
export function pointIn(clientX: number, clientY: number, onScreen: RectLike, label: Size): Point {
  return {
    x: clamp(((clientX - onScreen.left) / onScreen.width) * label.width, 0, label.width),
    y: clamp(((clientY - onScreen.top) / onScreen.height) * label.height, 0, label.height),
  }
}

function bounds(frames: Frame[]): Frame {
  const x = Math.min(...frames.map(f => f.x))
  const y = Math.min(...frames.map(f => f.y))
  const right = Math.max(...frames.map(f => f.x + f.w))
  const bottom = Math.max(...frames.map(f => f.y + f.h))
  return { x, y, w: right - x, h: bottom - y }
}

function alignedTo(f: Frame, b: Frame, edge: AlignEdge): Partial<Frame> {
  switch (edge) {
    case 'left':
      return { x: b.x }
    case 'center':
      return { x: b.x + (b.w - f.w) / 2 }
    case 'right':
      return { x: b.x + b.w - f.w }
    case 'top':
      return { y: b.y }
    case 'middle':
      return { y: b.y + (b.h - f.h) / 2 }
    case 'bottom':
      return { y: b.y + b.h - f.h }
  }
}

/** The part of a move by (dx, dy) that keeps all the frames, moved together, on the label. */
export function limitMove(
  frames: Frame[],
  dx: number,
  dy: number,
  label: Size
): { dx: number; dy: number } {
  const b = bounds(frames)
  return {
    dx: clamp(dx, Math.min(0, -b.x), Math.max(0, label.width - b.x - b.w)),
    dy: clamp(dy, Math.min(0, -b.y), Math.max(0, label.height - b.y - b.h)),
  }
}

/**
 * Frames aligned on `edge`: to the joint bounds of `anchors` (frames that stay put) when there
 * are any, else one frame to the label and several to their joint bounds.
 */
export function alignFrames(
  frames: Frame[],
  edge: AlignEdge,
  label: Size,
  anchors: Frame[] = []
): Frame[] {
  if (frames.length === 0) return frames
  const b =
    anchors.length > 0
      ? bounds(anchors)
      : frames.length === 1
        ? { x: 0, y: 0, w: label.width, h: label.height }
        : bounds(frames)
  return frames.map(f => clampFrame({ ...f, ...alignedTo(f, b, edge) }, label))
}

/**
 * Frames spaced evenly along `axis`: the first and last (by position) stay, the
 * others get equal gaps between them. Fewer than three frames are returned as is.
 */
export function distributeFrames(frames: Frame[], axis: 'x' | 'y', label: Size): Frame[] {
  if (frames.length < 3) return frames
  const pos = axis
  const size = axis === 'x' ? 'w' : 'h'
  const order = frames.map((_, i) => i).sort((a, b) => frames[a][pos] - frames[b][pos])
  const first = frames[order[0]]
  const last = frames[order[order.length - 1]]
  const span = last[pos] + last[size] - first[pos]
  const used = frames.reduce((sum, f) => sum + f[size], 0)
  const space = (span - used) / (frames.length - 1)
  const result = [...frames]
  let cursor = first[pos]
  for (const i of order) {
    result[i] = clampFrame({ ...frames[i], [pos]: cursor }, label)
    cursor += frames[i][size] + space
  }
  return result
}

/** A block id no block in `taken` has (layouts allow 1–40 characters). */
export function newBlockId(taken: Iterable<string>): string {
  const used = new Set(taken)
  for (;;) {
    const id = `b-${crypto.randomUUID().slice(0, 8)}`
    if (!used.has(id)) return id
  }
}
