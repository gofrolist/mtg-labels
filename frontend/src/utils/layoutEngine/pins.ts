/**
 * How a layout drawn on one label size follows another: each block keeps its
 * distance from the edges it is pinned to. Twin of `resolve_box` in the
 * backend's planner. Free of the width table, so the app's main chunk may use it.
 */
import type { Block, LabelLayout, Margins, PinX, PinY, TextBlock } from '../../types/labelLayout'

/** A box in label-local points, origin top-left, y down. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

// A box cut down to this many points or less holds nothing printable.
export const MIN_BOX = 1e-6

/**
 * [start, size] on an axis `grow` points longer than the one it was drawn on; `near` and `far`
 * are how much wider the margins at its start and end are.
 */
function pinned(
  start: number,
  size: number,
  pin: PinX | PinY,
  grow: number,
  near: number,
  far: number
): [number, number] {
  if (pin === 'right' || pin === 'bottom') return [start + grow - far, size]
  if (pin === 'center' || pin === 'middle') return [start + grow / 2, size]
  if (pin === 'stretch') return [start + near, size + grow - near - far]
  return [start + near, size]
}

/** The margins the layout was drawn with. */
export function layoutMargins(layout: LabelLayout): Margins {
  return [layout.marginX, layout.marginY]
}

/** The block's [y, height] on a label `height` tall, before it is cut to it. */
function pinnedY(block: Block, layout: LabelLayout, height: number, [, marginY]: Margins) {
  // A template's y margin is only the space above its content, not below it.
  const near = marginY - layout.marginY
  return pinned(block.y, block.h, block.pinY, height - layout.height, near, 0)
}

/**
 * The block's box on a `width` × `height` label, cut to it; null when nothing is left. `margins`
 * are the template's: where they differ from the layout's, blocks pinned to an edge follow.
 */
export function resolveBox(
  block: Block,
  layout: LabelLayout,
  width: number,
  height: number,
  margins: Margins = layoutMargins(layout)
): Rect | null {
  const wider = margins[0] - layout.marginX
  const [x, w] = pinned(block.x, block.w, block.pinX, width - layout.width, wider, wider)
  const [y, h] = pinnedY(block, layout, height, margins)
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
  height: number,
  margins: Margins = layoutMargins(layout)
): [number, number] {
  if (block.overflow === 'fit' || block.overflow === 'wrap') return [box.y, box.h]
  return pinnedY(block, layout, height, margins)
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
