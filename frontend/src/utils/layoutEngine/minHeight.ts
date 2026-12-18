/**
 * How short a label a saved layout prints on. Frames are fractions of the label
 * but text sizes are points: on a shorter label every box shrinks while its line
 * keeps its height, so a line taller than its box spills past it (the planner
 * places it by the box's vertical align). That only matters once its ink leaves
 * the label, or runs into a line from a block stacked above or below it.
 */
import type { Condition, LabelLayout, TextBlock } from '../../types/labelLayout'
import { fontMetrics } from './fonts'

const EPS = 1e-9

/**
 * The line box's top on a label `height` points tall is `at * height + offset`. Its ink runs
 * from `inkTop` below that (cap height: the space above it holds only accents) to `line`, the
 * box's height (the descender line).
 */
interface LinePlace {
  block: TextBlock
  at: number
  offset: number
  inkTop: number
  line: number
}

/**
 * Where the block's shortest printed line sits as the label's height changes. "fit"
 * sizes its text to the box down to its minimum size, "wrap" keeps one line in a
 * short box, the others keep their size (shrink only shrinks for width).
 */
function linePlace(block: TextBlock): LinePlace {
  const metrics = fontMetrics(block.font)
  const size = block.overflow === 'fit' ? block.minSize : block.size
  const line = (metrics.ascent - metrics.descent) * size
  const inkTop = (metrics.ascent - metrics.capHeight) * size
  const at = { top: block.y, middle: block.y + block.h / 2, bottom: block.y + block.h }[
    block.valign
  ]
  const offset = { top: 0, middle: -line / 2, bottom: -line }[block.valign]
  return { block, at, offset, inkTop, line }
}

/** Whether two blocks can print on the same label: no field one needs that the other needs absent. */
function canPrintTogether(a: Condition[], b: Condition[]): boolean {
  return !a.some(x => b.some(y => x.field === y.field && x.present !== y.present))
}

/** Something a label `height` points tall gets wrong, and the shortest label without it. */
export interface HeightProblem {
  /** One block: its line runs off the label. Two: their lines overlap. */
  blocks: TextBlock[]
  minHeight: number
}

/** Every height limit the layout's text sets, each with the blocks it comes from. */
export function heightLimits(layout: LabelLayout): HeightProblem[] {
  const places = layout.blocks
    .filter((block): block is TextBlock => block.type === 'text')
    .map(linePlace)
  const limits: HeightProblem[] = []
  for (const p of places) {
    // Top edge: at * h + offset + inkTop >= 0. Bottom edge: at * h + offset + line <= h.
    const top = p.at > EPS ? Math.max(0, -(p.offset + p.inkTop) / p.at) : 0
    const bottom = p.at < 1 - EPS ? (p.offset + p.line) / (1 - p.at) : 0
    limits.push({ blocks: [p.block], minHeight: Math.max(top, bottom) })
  }
  places.forEach((a, i) => {
    for (const b of places.slice(i + 1)) {
      // Only boxes stacked one wholly above the other: boxes side by side or overlapping
      // were drawn that way, and text flowing around a block above keeps out of its way.
      const [upper, lower] = a.block.y <= b.block.y ? [a, b] : [b, a]
      if (upper.block.y + upper.block.h > lower.block.y + EPS) continue
      const overlapX =
        Math.min(a.block.x + a.block.w, b.block.x + b.block.w) - Math.max(a.block.x, b.block.x)
      if (overlapX <= EPS || lower.at - upper.at <= EPS) continue
      if (!canPrintTogether(a.block.showWhen, b.block.showWhen)) continue
      // The upper line's ink stays above the lower line's.
      const need = (upper.offset + upper.line - lower.offset - lower.inkTop) / (lower.at - upper.at)
      limits.push({ blocks: [upper.block, lower.block], minHeight: need })
    }
  })
  return limits
}

/** Shortest label (points) on which no text runs off the label or into other text; 0 when nothing limits it. */
export function layoutMinHeight(layout: LabelLayout): number {
  return heightLimits(layout).reduce((highest, limit) => Math.max(highest, limit.minHeight), 0)
}

/** What goes wrong with the layout's text on a label `height` points tall. */
export function heightProblems(layout: LabelLayout, height: number): HeightProblem[] {
  return heightLimits(layout).filter(limit => limit.minHeight > height + 1e-6)
}
