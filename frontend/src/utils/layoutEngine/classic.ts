/**
 * Classic: the default label, as a layout built for one template, in points with pins
 * that keep a copy of it close to Classic on other templates.
 * Port of backend/src/label_layouts/classic.py — keep the arithmetic order.
 */
import {
  CLASSIC_ID,
  type Block,
  type Condition,
  type FontId,
  type IconBlock,
  type IconFieldId,
  type PinX,
  type LabelGeometry,
  type LabelLayout,
  type TextBlock,
  type Valign,
} from '../../types/labelLayout'
import { fontMetrics, type FontMetrics } from './fonts'

const FONT_SIZE_ROW1 = 11
const FONT_SIZE_ROW2 = 10
const SET_SYMBOL_MAX_WIDTH = 30
const LETTER_FONT_SCALE = 0.5
const LETTER_MAX_FONT_SIZE = 40
const TITLE_FONT: FontId = 'EBGaramondBold'
const SUBTITLE_FONT: FontId = 'SourceSansProRegular'
const LINE_GAP = 4
const NARROW_LABEL_WIDTH = 60
const MIN_FRACTION = 0.01

/** Font size (points) for the alphabet divider letter on a label of this height. */
export function letterFontSize(labelHeight: number): number {
  return Math.min(labelHeight * LETTER_FONT_SCALE, LETTER_MAX_FONT_SIZE)
}

export function classicLayout(template: LabelGeometry): LabelLayout {
  const width = template.label_width
  const height = template.label_height
  let marginX = template.label_margin_x
  let marginY = template.label_margin_y
  let blocks = classicBlocks(width, height, marginX, marginY)
  if (blocks.length === 0) {
    // Margins ate the label: print edge to edge instead of an empty layout.
    marginX = marginY = 0
    blocks = classicBlocks(width, height, marginX, marginY)
  }
  const narrow = width < NARROW_LABEL_WIDTH
  return {
    version: 2,
    id: CLASSIC_ID,
    name: 'Classic',
    width,
    height,
    marginX: template.label_margin_x,
    marginY: template.label_margin_y,
    gap: narrow ? 3 : 5,
    blocks,
  }
}

function classicBlocks(width: number, height: number, marginX: number, marginY: number): Block[] {
  const narrow = width < NARROW_LABEL_WIDTH
  const symbolW = narrow ? Math.min(SET_SYMBOL_MAX_WIDTH, width * 0.4) : SET_SYMBOL_MAX_WIDTH
  const gap = narrow ? 3 : 5
  const symbolAreaStart = width - marginX - symbolW - gap
  const rightMargin = width - marginX

  const title = fontMetrics(TITLE_FONT)
  const subtitle = fontMetrics(SUBTITLE_FONT)
  const baseline1 = marginY + FONT_SIZE_ROW1
  const baseline2 = baseline1 + FONT_SIZE_ROW1 + LINE_GAP
  // Symbols span the two text lines: from the title's box top to the
  // subtitle's box bottom, centred in that row.
  const symbolTop = baseline1 - title.ascent * FONT_SIZE_ROW1
  const symbolBottom = baseline2 - subtitle.descent * FONT_SIZE_ROW2
  const symbolH = symbolBottom - symbolTop

  /** (x, w) in points, kept on the label and at least a sliver wide. */
  const spanX = (x0In: number, x1In: number): [number, number] => {
    const x0 = Math.min(Math.max(x0In, 0), width * (1 - MIN_FRACTION))
    const x1 = Math.min(Math.max(x1In, x0 + MIN_FRACTION * width), width)
    return [x0, x1 - x0]
  }

  /** (y, h, valign) in points, or null when the span is below the label or a sliver. */
  const spanY = (
    top: number,
    bottom: number,
    anchorIn: 'top' | 'bottom'
  ): [number, number, Valign] | null => {
    let anchor = anchorIn
    if (top >= height) return null
    if (top < 0) anchor = 'bottom'
    if (bottom > height) anchor = 'top'
    const y0 = Math.max(top, 0)
    const y1 = Math.min(bottom, height)
    if (y1 - y0 < MIN_FRACTION * height) return null
    return [y0, y1 - y0, anchor]
  }

  const textBlock = (b: Partial<TextBlock> & Pick<TextBlock, 'id' | 'text' | 'font' | 'size'>) =>
    ({
      type: 'text',
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      pinX: 'stretch',
      pinY: 'top',
      align: 'left',
      valign: 'top',
      showWhen: [],
      locked: false,
      fallbacks: [],
      minSize: 4,
      uppercase: false,
      overflow: 'truncate',
      lineHeight: 1.2,
      avoid: true,
      ...b,
    }) as TextBlock

  const textLine = (
    id: string,
    text: string,
    x1: number,
    baseline: number,
    metrics: FontMetrics,
    font: FontId,
    size: number,
    fallbacks: string[] = [],
    showWhen: Condition[] = []
  ): TextBlock | null => {
    const vertical = spanY(
      baseline - metrics.ascent * size,
      baseline - metrics.descent * size,
      'top'
    )
    if (vertical === null) return null
    const [y, h, valign] = vertical
    const [x, w] = spanX(marginX, x1)
    return textBlock({ id, x, y, w, h, valign, text, fallbacks, font, size, showWhen })
  }

  const icon = (
    id: string,
    source: IconFieldId,
    x0: number,
    iconW: number,
    pinX: PinX,
    showWhen: Condition[] = []
  ): IconBlock | null => {
    const vertical = spanY(symbolTop, symbolBottom, 'top')
    if (vertical === null) return null
    const [y, h] = vertical
    const [x, w] = spanX(x0, x0 + iconW)
    return {
      type: 'icon',
      id,
      source,
      x,
      y,
      w,
      h,
      pinX,
      pinY: 'top',
      align: 'center',
      valign: 'middle',
      showWhen,
      locked: false,
    }
  }

  const noRarity: Condition = { field: 'rarity', present: false }
  const hasRarity: Condition = { field: 'rarity', present: true }
  const noDivider: Condition = { field: 'divider_type', present: false }
  const row1 = [title, TITLE_FONT, FONT_SIZE_ROW1] as const
  const row2 = [subtitle, SUBTITLE_FONT, FONT_SIZE_ROW2] as const

  const blocks: (Block | null)[] = [
    textLine('title', '{short_name}', symbolAreaStart, baseline1, ...row1),
    textLine('title-type', '{card_type}', rightMargin, baseline1, ...row1),
    textLine(
      'subtitle',
      '{code} - {released:MMMM yyyy}',
      symbolAreaStart,
      baseline2,
      ...row2,
      ['{code} - {released:MMM yyyy}', '{code} - {released:yyyy}'],
      [noRarity, noDivider]
    ),
    textLine(
      'subtitle-rarity',
      '{code} - {rarity}',
      symbolAreaStart,
      baseline2,
      ...row2,
      [],
      [hasRarity, noDivider]
    ),
    textLine(
      'subtitle-divider',
      '{divider_color} - {divider_type}',
      symbolAreaStart,
      baseline2,
      ...row2
    ),
    textLine('subtitle-type', '{color}', rightMargin, baseline2, ...row2),
    icon('set-symbol', 'set_symbol', rightMargin - symbolW, symbolW, 'right'),
  ]

  // The mana symbol pushes the text right by the width it reserves and the gap;
  // where that leaves no room for text, the legacy renderer left it out.
  const manaW = Math.min(symbolW, symbolH)
  const manaRoom = marginX + manaW + gap
  const manaOnSets = manaRoom < symbolAreaStart
  if (manaOnSets) {
    blocks.push(icon('mana-symbol', 'mana_symbol', marginX, manaW, 'left'))
  } else if (manaRoom < rightMargin) {
    blocks.push(
      icon('mana-symbol', 'mana_symbol', marginX, manaW, 'left', [
        { field: 'card_type', present: true },
      ])
    )
  }

  // Divider letter (sets view only): right-aligned a gap before the set
  // symbol, its capitals centred on the symbol row. Its box starts a gap after
  // the text start, past the mana symbol wherever one can print on set labels,
  // so one block serves labels with and without it; overflow "hide" drops the
  // letter where that room is too narrow for it. The box is centred on the letter
  // and no taller than the symbol row (the letter's own line is taller: it would
  // reach the label's edges), so a shorter label needn't cut it.
  const letterSize = Math.max(4, letterFontSize(height))
  const letterBaseline = (symbolTop + symbolBottom) / 2 + (title.capHeight * letterSize) / 2
  const letterMiddle = letterBaseline - ((title.ascent + title.descent) * letterSize) / 2
  const letterHalf = Math.min(symbolH / 2, letterMiddle, height - letterMiddle)
  const letterX = (manaOnSets ? manaRoom : marginX) + gap
  if (letterHalf * 2 >= MIN_FRACTION * height && letterX < symbolAreaStart) {
    blocks.push(
      textBlock({
        id: 'letter',
        x: letterX,
        y: letterMiddle - letterHalf,
        w: symbolAreaStart - letterX,
        h: letterHalf * 2,
        // From past the mana symbol to before the set symbol.
        pinX: 'stretch',
        align: 'right',
        valign: 'middle',
        text: '{letter}',
        font: TITLE_FONT,
        size: letterSize,
        overflow: 'hide',
        avoid: false,
      })
    )
  }

  return blocks.filter((block): block is Block => block !== null)
}
