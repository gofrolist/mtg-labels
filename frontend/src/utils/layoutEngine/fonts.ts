import metricsTable from '../../data/font-metrics.json'
import type { FontId } from '../../types/labelLayout'

interface FontEntry {
  ascent: number
  descent: number
  capHeight: number
  defaultWidth: number
  widths: Record<string, number>
}

const TABLE = metricsTable as Record<FontId, FontEntry>

export interface FontMetrics {
  ascent: number
  descent: number
  capHeight: number
}

export function fontMetrics(font: FontId): FontMetrics {
  const { ascent, descent, capHeight } = TABLE[font]
  return { ascent, descent, capHeight }
}

// The table covers the Latin ranges (Basic Latin, Latin-1, Latin Extended-A, general
// punctuation, ™): any other character measures `defaultWidth` here but its real width in the PDF.
/** Each code point's advance in 1/1000 em: the terms ReportLab's stringWidth sums. */
export function charAdvances(text: string, font: FontId): number[] {
  const { widths, defaultWidth } = TABLE[font]
  return Array.from(text, char => widths[String(char.codePointAt(0))] ?? defaultWidth)
}

/** Advance width in points: ReportLab's `0.001 * size * sum`, no kerning. */
export function stringWidth(text: string, font: FontId, size: number): number {
  return 0.001 * size * charAdvances(text, font).reduce((sum, advance) => sum + advance, 0)
}
