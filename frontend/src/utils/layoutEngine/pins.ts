/**
 * How a layout drawn on one label size follows another: each block keeps its
 * distance from the edges it is pinned to. Twin of `resolve_box` in the
 * backend's planner. Free of the width table, so the app's main chunk may use it.
 */
import type { Block, LabelLayout, PinX, PinY, TextBlock } from '../../types/labelLayout'

/** A box in label-local points, origin top-left, y down. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

// A box cut down to this many points or less holds nothing printable.
export const MIN_BOX = 1e-6

function pinned(start: number, size: number, pin: PinX | PinY, grow: number): [number, number] {
  if (pin === 'right' || pin === 'bottom') return [start + grow, size]
  if (pin === 'center' || pin === 'middle') return [start + grow / 2, size]
  if (pin === 'stretch') return [start, size + grow]
  return [start, size]
}

/** The block's box on a `width` × `height` label, cut to it; null when nothing is left. */
export function resolveBox(
  block: Block,
  layout: LabelLayout,
  width: number,
  height: number
): Rect | null {
  const [x, w] = pinned(block.x, block.w, block.pinX, width - layout.width)
  const [y, h] = pinned(block.y, block.h, block.pinY, height - layout.height)
  const left = Math.max(x, 0)
  const right = Math.min(x + w, width)
  const top = Math.max(y, 0)
  const bottom = Math.min(y + h, height)
  if (right - left <= MIN_BOX || bottom - top <= MIN_BOX) return null
  return { x: left, y: top, w: right - left, h: bottom - top }
}

/**
 * The [y, height] a text block's text is aligned in on a label `height` tall: its box before it
 * was cut to the label, so that a cut doesn't move the text. Text sized to its box's height
 * ("fit", "wrap") is aligned in the cut box instead.
 */
export function alignSpan(
  block: TextBlock,
  box: Rect,
  layout: LabelLayout,
  height: number
): [number, number] {
  if (block.overflow === 'fit' || block.overflow === 'wrap') return [box.y, box.h]
  return pinned(block.y, block.h, block.pinY, height - layout.height)
}

// A box this much (a fraction of the label) nearer one edge than the other is pinned to it.
const NEARER = 0.1

/**
 * Pins for a box placed on a `width` × `height` label. Across: stretch a box wider than half
 * the label, else pin it to the nearer edge, or centre it when it is about as far from both.
 * Down: stretch a box taller than three quarters of the label, pin it to the bottom when it is
 * clearly nearer the bottom, else to the top, as Classic's rows are. Labels are short, so a row
 * about as far from both edges belongs with the rows above it.
 */
export function guessPins(box: Rect, width: number, height: number): { pinX: PinX; pinY: PinY } {
  const left = box.x
  const right = width - box.x - box.w
  const top = box.y
  const bottom = height - box.y - box.h
  const pinX: PinX =
    box.w > width / 2
      ? 'stretch'
      : Math.abs(left - right) <= width * NEARER
        ? 'center'
        : left < right
          ? 'left'
          : 'right'
  const pinY: PinY =
    box.h > (height * 3) / 4 ? 'stretch' : bottom < top - height * NEARER ? 'bottom' : 'top'
  return { pinX, pinY }
}
