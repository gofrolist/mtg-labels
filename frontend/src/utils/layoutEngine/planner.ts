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
import { fontMetrics } from './fonts'
import { alignSpan, resolveBox, type Rect } from './pins'
import { isTextField, parseTemplate, resolveTemplate, type Token } from './template'
import { fitText } from './textFit'

export const MAX_RESOLVED_TEXT_LENGTH = 200

const right = (r: Rect) => r.x + r.w
const bottom = (r: Rect) => r.y + r.h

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
  [alignY, alignH]: Span,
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
  const metrics = fontMetrics(block.font)
  const size = fitted.size
  const step = size * block.lineHeight
  const lineBox = (metrics.ascent - metrics.descent) * size
  const blockH = (fitted.lines.length - 1) * step + lineBox
  const top = aligned(alignY, alignH, blockH, block.valign)

  const ops: TextOp[] = []
  const rects: Rect[] = []
  fitted.lines.forEach((line, number) => {
    if (!line) return
    const lineW = fitted.widths[number]
    const x = aligned(left, spanRight - left, lineW, block.align)
    const baseline = top + number * step + metrics.ascent * size
    ops.push({ kind: 'text', blockId: block.id, font: block.font, size, text: line, x, baseline })
    rects.push({ x, y: baseline - metrics.ascent * size, w: lineW, h: lineBox })
  })
  return [ops, rects]
}
