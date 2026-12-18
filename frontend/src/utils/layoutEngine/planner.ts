/**
 * Turn a layout into draw operations for one label. Twin of the backend's
 * label_layouts/planner.py: pure, no canvas. Coordinates are label-local
 * points, origin top-left, y down; a text op's `baseline` is the y of its baseline.
 */
import type {
  DrawOp,
  IconBlock,
  IconOp,
  IconSizes,
  LabelLayout,
  LabelValues,
  Margins,
  TextBlock,
  TextOp,
} from '../../types/labelLayout'
import { capitalsTail, fontMetrics, stringWidth } from './fonts'
import { alignSpan, resolveBox, type Rect } from './pins'
import { isTextField, parseTemplate, resolveTemplate, type Token } from './template'
import { fitHeight, fitText } from './textFit'

export const MAX_RESOLVED_TEXT_LENGTH = 200

const right = (r: Rect) => r.x + r.w
const bottom = (r: Rect) => r.y + r.h

/** Characters other than capitals that reach below the baseline. */
export const LOW_CHARACTERS = /[a-z,;()[\]{}|_@$]/

type Span = readonly [number, number]

/**
 * Draw operations for one label, bottom of the stack first. `margins` are the template's
 * (see `resolveBox`); without them, the layout's own.
 */
export function planLabel(
  layout: LabelLayout,
  width: number,
  height: number,
  values: LabelValues,
  iconSizes: IconSizes,
  margins?: Margins
): DrawOp[] {
  const planned = new Map<number, DrawOp[]>()
  const drawnAbove: Rect[] = []
  // Top of the stack first: what a block takes up (an icon's box, a text's
  // drawn lines) must be known before the text below it flows around it.
  for (let index = layout.blocks.length - 1; index >= 0; index--) {
    const block = layout.blocks[index]
    if (!shown(block, values, iconSizes)) continue
    const box = resolveBox(block, layout, width, height, margins)
    if (box === null) continue
    let ops: DrawOp[]
    let rects: Rect[]
    if (block.type === 'icon') {
      const size = iconSizes[block.source]
      if (size === undefined) continue
      ops = [placeIcon(block, box, size)]
      // Text keeps clear of a printed icon's whole box, not just of what the
      // drawing fills.
      rects = [box]
    } else {
      const obstacles = block.avoid ? drawnAbove : []
      ;[ops, rects] = placeText(
        block,
        box,
        alignSpan(block, box, layout, height, margins),
        height,
        values,
        obstacles,
        layout.gap
      )
      if (ops.length === 0) continue
    }
    planned.set(index, ops)
    drawnAbove.push(...rects)
  }
  return [...planned.keys()].sort((a, b) => a - b).flatMap(index => planned.get(index) ?? [])
}

function shown(block: TextBlock | IconBlock, values: LabelValues, iconSizes: IconSizes): boolean {
  for (const condition of block.showWhen) {
    const present = isTextField(condition.field)
      ? Boolean(values[condition.field])
      : iconSizes[condition.field] !== undefined
    if (present !== condition.present) return false
  }
  return true
}

function aligned(start: number, span: number, size: number, how: string): number {
  if (how === 'left' || how === 'top') return start
  if (how === 'center' || how === 'middle') return start + (span - size) / 2
  return start + span - size
}

function placeIcon(block: IconBlock, box: Rect, size: readonly [number, number]): IconOp {
  const [intrinsicW, intrinsicH] = size
  const scale = Math.min(box.w / intrinsicW, box.h / intrinsicH)
  const w = intrinsicW * scale
  const h = intrinsicH * scale
  const x = aligned(box.x, box.w, w, block.align)
  const y = aligned(box.y, box.h, h, block.valign)
  return { kind: 'icon', blockId: block.id, source: block.source, x, y, w, h, scale }
}

/** The widest piece of the box's width left free by the blocks above it, or null. */
function freeSpan(box: Rect, obstacles: Rect[], gap: number): Span | null {
  let pieces: Span[] = [[box.x, right(box)]]
  for (const obstacle of obstacles) {
    if (bottom(obstacle) <= box.y || obstacle.y >= bottom(box)) continue
    const low = obstacle.x - gap
    const high = right(obstacle) + gap
    const remaining: Span[] = []
    for (const [start, end] of pieces) {
      if (high <= start || low >= end) {
        remaining.push([start, end])
        continue
      }
      if (low > start) remaining.push([start, low])
      if (high < end) remaining.push([high, end])
    }
    pieces = remaining
  }
  if (pieces.length === 0) return null
  // Widest piece; the leftmost on equal width.
  let best = pieces[0]
  for (const piece of pieces.slice(1)) {
    const w = piece[1] - piece[0]
    const bestW = best[1] - best[0]
    if (w > bestW || (w === bestW && piece[0] < best[0])) best = piece
  }
  return best
}

const parsedCache = new Map<string, (string | Token)[]>()
// The editor makes a new template string per keystroke; bound the cache like the
// backend's lru_cache(maxsize=4096) (clearing whole is simple and enough).
const PARSED_CACHE_MAX = 4096

/** `parseTemplate`, once per template rather than once per label (don't mutate). */
function parsed(template: string): (string | Token)[] {
  let result = parsedCache.get(template)
  if (result === undefined) {
    result = parseTemplate(template)
    if (parsedCache.size >= PARSED_CACHE_MAX) parsedCache.clear()
    parsedCache.set(template, result)
  }
  return result
}

function placeText(
  block: TextBlock,
  box: Rect,
  alignIn: Span,
  height: number,
  values: LabelValues,
  obstacles: Rect[],
  gap: number
): [DrawOp[], Rect[]] {
  const main = resolveTemplate(parsed(block.text), values, MAX_RESOLVED_TEXT_LENGTH)
  if (main === null) return [[], []]
  let candidates = [main]
  for (const fallback of block.fallbacks) {
    const resolved = resolveTemplate(parsed(fallback), values, MAX_RESOLVED_TEXT_LENGTH)
    if (resolved !== null) candidates.push(resolved)
  }
  if (block.uppercase) {
    // Upper-casing can lengthen a string ("ß" -> "SS"), so cut again after it.
    candidates = candidates.map(c =>
      Array.from(c.toUpperCase()).slice(0, MAX_RESOLVED_TEXT_LENGTH).join('')
    )
  }

  const span = freeSpan(box, obstacles, gap)
  if (span === null) return [[], []]
  const [left, spanRight] = span
  const fitted = fitText(
    candidates,
    block.font,
    block.size,
    block.minSize,
    block.overflow,
    block.lineHeight,
    spanRight - left,
    box.h
  )
  const textLine = (line: string, size: number, lineW: number, baseline: number) => {
    const { ascent, descent } = fontMetrics(block.font)
    const x = aligned(left, spanRight - left, lineW, block.align)
    const op: TextOp = {
      kind: 'text',
      blockId: block.id,
      font: block.font,
      size,
      text: line,
      x,
      baseline,
    }
    const rect = { x, y: baseline - ascent * size, w: lineW, h: (ascent - descent) * size }
    return [op, rect] as const
  }
  if (block.overflow === 'shrink') {
    const line = fitted.lines[0]
    const raised = raiseTail(block, box, alignIn, height, line, fitted.size)
    if (raised !== null) {
      const [size, baseline] = raised
      const [op, rect] = textLine(line, size, stringWidth(line, block.font, size), baseline)
      return [[op], [rect]]
    }
  }
  const metrics = fontMetrics(block.font)
  const size = fitted.size
  const step = size * block.lineHeight
  const lineBox = (metrics.ascent - metrics.descent) * size
  const blockH = (fitted.lines.length - 1) * step + lineBox
  const top = aligned(...alignIn, blockH, block.valign)

  const ops: TextOp[] = []
  const rects: Rect[] = []
  fitted.lines.forEach((line, number) => {
    if (!line) return
    const baseline = top + number * step + metrics.ascent * size
    const [op, rect] = textLine(line, size, fitted.widths[number], baseline)
    ops.push(op)
    rects.push(rect)
  })
  return [ops, rects]
}

/**
 * The [size, baseline] that keep the tail of a J or Q on the label; null to leave the line be.
 * Only for capitals that fit the label but for that tail. The line moves up, as far as its
 * box's top, and shrinks by what that leaves too tall.
 */
function raiseTail(
  block: TextBlock,
  box: Rect,
  alignIn: Span,
  height: number,
  line: string,
  size: number
): [number, number] | null {
  const tail = LOW_CHARACTERS.test(line) ? 0 : capitalsTail(line, block.font)
  if (tail === 0) return null
  const metrics = fontMetrics(block.font)
  const baselineAt = (at: number) =>
    aligned(...alignIn, (metrics.ascent - metrics.descent) * at, block.valign) + metrics.ascent * at
  const baseline = baselineAt(size)
  if (baseline > height || baseline + tail * size <= height) return null
  const fitting = fitHeight(size, block.minSize, metrics.capHeight + tail, height - box.y)
  if (fitting === null) return null
  return [fitting, Math.min(baselineAt(fitting), height - tail * fitting)]
}
