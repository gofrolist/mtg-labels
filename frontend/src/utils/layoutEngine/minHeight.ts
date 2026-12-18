/**
 * How short a label a saved layout prints on. Blocks follow the label by their pins
 * (pins.ts) while text keeps its size in points, so on a shorter label a line can
 * spill past its box (the planner places it by the box's vertical align). That only
 * matters once its ink leaves the label, or runs into a line from a block stacked
 * above or below it.
 */
import type {
  Condition,
  LabelLayout,
  Margins,
  TextBlock,
  TextFieldId,
} from '../../types/labelLayout'
import { capitalTail, fontMetrics, type TailedCapital } from './fonts'
import { LOW_CHARACTERS } from './planner'
import { layoutMargins, resolveBox } from './pins'
import { parseTemplate } from './template'

const EPS = 1e-9

/** Fields whose values are capitals and digits: only a J's or Q's tail hangs below the baseline. */
const CAPITAL_FIELDS: ReadonlySet<TextFieldId> = new Set(['letter', 'rarity_code', 'code'])

/** Whether every text the block can print is capitals. */
function capitalsOnly(block: TextBlock): boolean {
  return [block.text, ...block.fallbacks].every(template =>
    parseTemplate(template).every(part =>
      typeof part === 'string'
        ? !LOW_CHARACTERS.test(part)
        : CAPITAL_FIELDS.has(part.field) || (block.uppercase && part.field !== 'released')
    )
  )
}

const TAILED: readonly TailedCapital[] = ['J', 'Q']

/**
 * How far below the baseline the capitals a block prints reach, as a fraction of its size, on
 * labels whose divider letter is `letter` (null: one without a tail). None for "shrink": the
 * planner moves and shrinks the line until its tails fit.
 */
function capitalsDepth(block: TextBlock, letter: TailedCapital | null): number {
  if (block.overflow === 'shrink') return 0
  const prints = (capital: TailedCapital) =>
    [block.text, ...block.fallbacks].some(template =>
      parseTemplate(template).some(part => {
        if (typeof part === 'string') return part.includes(capital)
        if (part.field === 'letter') return capital === letter
        return part.field !== 'rarity_code' // C, U, R or M
      })
    )
  return Math.max(0, ...TAILED.filter(prints).map(capital => capitalTail(block.font, capital)))
}

/** `a * height + b`: a vertical position on a label `height` points tall. */
interface Linear {
  a: number
  b: number
}

/**
 * Where the block's printed line sits as the label's height changes: its line box's top is
 * `at`, its ink runs from `inkTop` below that (cap height: the space above holds only accents)
 * to `inkBottom` (the descender line, or where capitals end). "fit" sizes its text to the
 * box down to its minimum size, "wrap" keeps one line in a short box, the others keep their
 * size (shrink only shrinks for width and for tails).
 */
interface LinePlace {
  block: TextBlock
  at: Linear
  inkTop: number
  inkBottom: number
}

function linePlace(
  block: TextBlock,
  layout: LabelLayout,
  [, marginY]: Margins,
  letter: TailedCapital | null
): LinePlace {
  const metrics = fontMetrics(block.font)
  const size = block.overflow === 'fit' ? block.minSize : block.size
  const line = (metrics.ascent - metrics.descent) * size
  const inkTop = (metrics.ascent - metrics.capHeight) * size
  const inkBottom = capitalsOnly(block)
    ? (metrics.ascent + capitalsDepth(block, letter)) * size
    : line
  // The box on a label h tall: its top and height, by its vertical pin.
  const grow = (start: number, k: number): Linear => ({ a: k, b: start - k * layout.height })
  const lower = marginY - layout.marginY // how much further down the template's content starts
  const top = {
    top: grow(block.y + lower, 0),
    middle: grow(block.y, 0.5),
    bottom: grow(block.y, 1),
  }
  const boxTop = block.pinY === 'stretch' ? top.top : top[block.pinY]
  const boxH = block.pinY === 'stretch' ? grow(block.h - lower, 1) : grow(block.h, 0)
  // The line by the vertical align: top, centred or at the bottom of the box.
  const k = { top: 0, middle: 0.5, bottom: 1 }[block.valign]
  const at = { a: boxTop.a + k * boxH.a, b: boxTop.b + k * (boxH.b - line) }
  return { block, at, inkTop, inkBottom }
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

/**
 * Every height limit the layout's text sets on a label `width` points wide, of a template with
 * these inner margins (the layout's own unless given). `letter` is the divider letter it prints
 * when that one has a tail.
 */
export function heightLimits(
  layout: LabelLayout,
  width: number,
  margins: Margins = layoutMargins(layout),
  letter: TailedCapital | null = null
): HeightProblem[] {
  const places = layout.blocks
    .filter((block): block is TextBlock => block.type === 'text')
    .map(block => linePlace(block, layout, margins, letter))
  const limits: HeightProblem[] = []
  for (const { block, at, inkTop, inkBottom } of places) {
    // Top edge: at + inkTop >= 0. Bottom edge: at + inkBottom <= h. Where the line doesn't move
    // with the label's height (a == 0 for the top edge, 1 for the bottom), height can't help.
    const top = at.a > EPS ? Math.max(0, -(at.b + inkTop) / at.a) : 0
    const bottom = at.a < 1 - EPS ? (at.b + inkBottom) / (1 - at.a) : 0
    limits.push({ blocks: [block], minHeight: Math.max(top, bottom) })
  }
  const span = (block: TextBlock) => resolveBox(block, layout, width, layout.height, margins)
  places.forEach((a, i) => {
    for (const b of places.slice(i + 1)) {
      // Only boxes stacked one wholly above the other: boxes side by side or overlapping
      // were drawn that way, and text flowing around a block above keeps out of its way.
      const [upper, lower] = a.block.y <= b.block.y ? [a, b] : [b, a]
      if (upper.block.y + upper.block.h > lower.block.y + EPS) continue
      const [sa, sb] = [span(a.block), span(b.block)]
      if (!sa || !sb || Math.min(sa.x + sa.w, sb.x + sb.w) - Math.max(sa.x, sb.x) <= EPS) continue
      if (lower.at.a - upper.at.a <= EPS) continue
      if (!canPrintTogether(a.block.showWhen, b.block.showWhen)) continue
      // The upper line's ink stays above the lower line's.
      const need =
        (upper.at.b + upper.inkBottom - lower.at.b - lower.inkTop) / (lower.at.a - upper.at.a)
      limits.push({ blocks: [upper.block, lower.block], minHeight: need })
    }
  })
  return limits
}

/**
 * Shortest label (points) `width` wide on which no text runs off the label or into other
 * text; 0 when nothing limits it. Divider letters with a tail may need more: `tailedLetters`.
 */
export function layoutMinHeight(
  layout: LabelLayout,
  width: number,
  margins?: Margins,
  letter?: TailedCapital
): number {
  return heightLimits(layout, width, margins, letter).reduce(
    (highest, limit) => Math.max(highest, limit.minHeight),
    0
  )
}

/**
 * The divider letters whose tail needs a taller label than `layoutMinHeight`, and the shortest
 * label all of them print whole on; null when none does.
 */
export function tailedLetters(
  layout: LabelLayout,
  width: number,
  margins?: Margins
): { letters: TailedCapital[]; minHeight: number } | null {
  const plain = layoutMinHeight(layout, width, margins)
  const taller = TAILED.map(letter => ({
    letter,
    minHeight: layoutMinHeight(layout, width, margins, letter),
  })).filter(({ minHeight }) => minHeight > plain + EPS)
  if (taller.length === 0) return null
  return {
    letters: taller.map(({ letter }) => letter),
    minHeight: Math.max(...taller.map(({ minHeight }) => minHeight)),
  }
}

/** What goes wrong with the layout's text on a `width` × `height` label. */
export function heightProblems(
  layout: LabelLayout,
  width: number,
  height: number,
  margins?: Margins
): HeightProblem[] {
  return heightLimits(layout, width, margins).filter(limit => limit.minHeight > height + 1e-6)
}
