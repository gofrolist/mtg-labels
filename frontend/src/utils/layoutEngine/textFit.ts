/**
 * Fit a text block's candidates (its text, then its fallbacks) into a span.
 *
 * A port of backend/src/label_layouts/text_fit.py: same arithmetic, same order,
 * same comparisons, so the preview makes the PDF's choices. Strings are indexed
 * by code point, as Python does.
 */
import type { FontId, Overflow } from '../../types/labelLayout'
import { charAdvances, fontMetrics } from './fonts'

export const ELLIPSIS = '...'
const SIZE_STEP = 0.5
const MAX_FIT_SIZE = 72
const EPS = 1e-6

/** Python's `str.isspace` characters, the ones `\S+` and `str.split()` break on. */
// eslint-disable-next-line no-control-regex -- the control characters are Python whitespace
const SPACE = /^[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]$/

export interface FittedText {
  lines: string[]
  size: number
  widths: number[]
}

/** Points from an advance sum, with ReportLab's operations in ReportLab's order. */
function width(advance: number, size: number): number {
  return 0.001 * size * advance
}

function sum(values: number[], start = 0): number {
  let total = start
  for (const value of values) total += value
  return total
}

/** A string and its per-code-point advances (1/1000 em). */
interface Measured {
  text: string
  advances: number[]
}

function total(measured: Measured): number {
  return sum(measured.advances)
}

/** Measures strings in one font; remembers the ellipsis' dot. */
class FontMeasurer {
  private dotAdvance: number | undefined

  constructor(readonly font: FontId) {}

  measure(text: string): Measured {
    return { text, advances: charAdvances(text, this.font) }
  }

  get dot(): number {
    this.dotAdvance ??= charAdvances('.', this.font)[0]
    return this.dotAdvance
  }

  get space(): number {
    return charAdvances(' ', this.font)[0]
  }
}

/**
 * `text` cut to `maxWidth` with `...` appended, and its width: the longest prefix whose
 * width plus the ellipsis fits, `...` alone when there is none. Unless `force`, a text
 * that fits is returned whole.
 */
function truncateMeasured(
  text: Measured,
  font: FontMeasurer,
  size: number,
  maxWidth: number,
  force = false
): [string, number] {
  const count = text.advances.length
  if (!force) {
    const whole = width(total(text), size)
    if (count === 0 || whole <= maxWidth) return [text.text, whole]
  }
  const prefix: number[] = [0]
  for (const advance of text.advances) prefix.push(prefix[prefix.length - 1] + advance)
  const dot = font.dot
  // The forced cut (a wrapped line that loses the lines after it) measures the whole line
  // first; the unforced one drops a character before measuring.
  for (let k = force ? count : count - 1; k >= 0; k--) {
    const candidate = width(prefix[k] + 3 * dot, size)
    if (k === 0 || candidate <= maxWidth) {
      return [Array.from(text.text).slice(0, k).join('') + ELLIPSIS, candidate]
    }
  }
  /* c8 ignore next */
  throw new Error('unreachable')
}

/** `text` cut to `maxWidth` with `...` appended. */
export function truncate(text: string, font: FontId, size: number, maxWidth: number): string {
  const measurer = new FontMeasurer(font)
  return truncateMeasured(measurer.measure(text), measurer, size, maxWidth)[0]
}

/** Greedy word wrap; a word wider than `maxWidth` gets a line of its own. Stops after `maxLines`. */
function wrap(
  text: string,
  font: FontMeasurer,
  size: number,
  maxWidth: number,
  maxLines?: number
): Measured[] {
  const lines: Measured[] = []
  const chars = Array.from(text)
  const advances = font.measure(text).advances
  const space = font.space
  let lineWords: string[] = []
  let lineAdvances: number[] = []
  let lineTotal = 0

  const words: { text: string; advances: number[] }[] = []
  let start = -1
  for (let i = 0; i <= chars.length; i++) {
    if (i < chars.length && !SPACE.test(chars[i])) {
      if (start < 0) start = i
    } else if (start >= 0) {
      words.push({ text: chars.slice(start, i).join(''), advances: advances.slice(start, i) })
      start = -1
    }
  }

  for (const word of words) {
    if (lineWords.length > 0) {
      const trial = sum(word.advances, lineTotal + space) // "<line> <word>"
      if (width(trial, size) > maxWidth + EPS) {
        lines.push({ text: lineWords.join(' '), advances: lineAdvances })
        if (lines.length === maxLines) return lines
        lineWords = [word.text]
        lineAdvances = word.advances
        lineTotal = sum(word.advances)
      } else {
        lineWords.push(word.text)
        lineAdvances = [...lineAdvances, space, ...word.advances]
        lineTotal = trial
      }
    } else {
      lineWords = [word.text]
      lineAdvances = word.advances
      lineTotal = sum(word.advances)
    }
  }
  if (lineWords.length > 0) lines.push({ text: lineWords.join(' '), advances: lineAdvances })
  return lines.length > 0 ? lines : [{ text: '', advances: [] }]
}

/** Greedy word wrap; a word wider than `maxWidth` gets a line of its own. */
export function wrapLines(text: string, font: FontId, size: number, maxWidth: number): string[] {
  return wrap(text, new FontMeasurer(font), size, maxWidth).map(line => line.text)
}

/** `start`, `start - 0.5`, … while above `stop`, then `stop`. */
function sizesDown(start: number, stop: number): number[] {
  const sizes: number[] = []
  let size = start
  while (size > stop + EPS) {
    sizes.push(size)
    size -= SIZE_STEP
  }
  sizes.push(stop)
  return sizes
}

/**
 * The largest size from `size` down whose ink (`ink` per point) is no taller than `room`;
 * null when even `minSize` is too tall.
 */
export function fitHeight(size: number, minSize: number, ink: number, room: number): number | null {
  return sizesDown(size, minSize).find(current => current * ink <= room + EPS) ?? null
}

function lineHeightOf(font: FontId, size: number): number {
  const metrics = fontMetrics(font)
  return (metrics.ascent - metrics.descent) * size
}

/** Choose the candidate, size and lines a text block prints. */
export function fitText(
  candidates: string[],
  font: FontId,
  size: number,
  minSize: number,
  overflow: Overflow,
  lineHeight: number,
  width: number,
  height: number
): FittedText {
  const measurer = new FontMeasurer(font)
  if (overflow === 'wrap') {
    return fitWrap(candidates, measurer, size, lineHeight, width, height)
  }

  let sizes: number[]
  if (overflow === 'truncate' || overflow === 'hide') {
    sizes = [size]
  } else if (overflow === 'shrink') {
    sizes = sizesDown(size, minSize)
  } else {
    // fit
    const tallest = Math.min(MAX_FIT_SIZE, height / lineHeightOf(font, 1.0))
    const start = Math.max(minSize, Math.floor(tallest / SIZE_STEP + EPS) * SIZE_STEP)
    sizes = sizesDown(start, minSize)
  }

  const measured = candidates.map(candidate => measurer.measure(candidate))
  const totals = measured.map(total)
  const limit = width + EPS
  for (const current of sizes) {
    for (let i = 0; i < candidates.length; i++) {
      const candidateWidth = 0.001 * current * totals[i]
      if (candidateWidth <= limit) {
        return { lines: [candidates[i]], size: current, widths: [candidateWidth] }
      }
    }
  }
  const last = sizes[sizes.length - 1]
  if (overflow === 'hide') return { lines: [], size: last, widths: [] }
  const [text, textWidth] = truncateMeasured(measured[measured.length - 1], measurer, last, width)
  return { lines: [text], size: last, widths: [textWidth] }
}

function fitWrap(
  candidates: string[],
  font: FontMeasurer,
  size: number,
  lineHeight: number,
  boxWidth: number,
  height: number
): FittedText {
  const step = size * lineHeight
  const first = lineHeightOf(font.font, size)

  const blockHeight = (count: number): number => (count - 1) * step + first

  // The most lines the box holds. A text with two more lines than that can't
  // fit, so wrapping stops there: what's left is never printed.
  const room = height >= first ? Math.max(1, Math.floor((height - first) / step + EPS) + 1) : 1
  let lines: Measured[] = []
  for (const candidate of candidates) {
    lines = wrap(candidate, font, size, boxWidth, room + 2)
    if (blockHeight(lines.length) > height + EPS) continue
    const widths = lines.map(line => width(total(line), size))
    if (widths.every(lineWidth => lineWidth <= boxWidth + EPS)) {
      return { lines: lines.map(line => line.text), size, widths }
    }
  }

  // `lines` holds the last candidate's lines.
  const kept = lines.slice(0, room).map(line => truncateMeasured(line, font, size, boxWidth))
  if (lines.length > room) {
    kept[kept.length - 1] = truncateMeasured(lines[room - 1], font, size, boxWidth, true)
  }
  return { lines: kept.map(([text]) => text), size, widths: kept.map(([, w]) => w) }
}
