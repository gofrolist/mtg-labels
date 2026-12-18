/**
 * How short a label a saved layout fits. Frames are fractions of the label but
 * text sizes are points, so on a shorter label every box shrinks while its text
 * does not: below a block's minimum its line no longer fits the box drawn for it.
 */
import type { LabelLayout, TextBlock } from '../../types/labelLayout'
import { fontMetrics } from './fonts'

const EPS = 1e-6
/**
 * A line still fits a box up to 2% shorter than it (0.3 pt at 11 pt): its height runs from the
 * font's ascender to its descender line, room most words don't use, and a box drawn by hand to
 * the text is rarely exact. Stricter, a box a hair short warns about overflow nobody can see.
 */
const FIT_TOLERANCE = 1.02

/**
 * Label height (points) below which one line of `block`'s text no longer fits
 * its box (`FIT_TOLERANCE`), or null when its box doesn't bound it: "hide" prints the text
 * whole or not at all (a big divider letter may stand out of its box on
 * purpose). "fit" sizes the text to the box, down to its minimum size.
 */
export function textBlockMinHeight(block: TextBlock): number | null {
  if (block.overflow === 'hide' || block.h <= 0) return null
  const size = block.overflow === 'fit' ? block.minSize : block.size
  const metrics = fontMetrics(block.font)
  return ((metrics.ascent - metrics.descent) * size) / (block.h * FIT_TOLERANCE)
}

/** Shortest label (points) on which every text block's line fits its box; 0 when none bounds it. */
export function layoutMinHeight(layout: LabelLayout): number {
  let highest = 0
  for (const block of layout.blocks) {
    if (block.type !== 'text') continue
    const need = textBlockMinHeight(block)
    if (need !== null && need > highest) highest = need
  }
  return highest
}

/** Text blocks whose line is taller than their box on a label `height` points tall. */
export function blocksTooTall(layout: LabelLayout, height: number): TextBlock[] {
  return layout.blocks.filter((block): block is TextBlock => {
    if (block.type !== 'text') return false
    const need = textBlockMinHeight(block)
    return need !== null && need > height + EPS
  })
}
