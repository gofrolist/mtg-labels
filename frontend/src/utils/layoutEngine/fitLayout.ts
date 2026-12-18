/**
 * A layout redrawn on another label size, for the editor. Apart from pins.ts because it needs
 * the fonts' metrics, which live with the width table the main chunk must not load.
 */
import type { Block, LabelLayout, TextBlock } from '../../types/labelLayout'
import { fontMetrics } from './fonts'
import { alignSpan, MIN_BOX, resolveBox, type Rect } from './pins'

/**
 * The text block in its cut `box`, its line still where the planner prints it. Where the cut
 * moved the edge (or the middle) the line is aligned to, the box is centred on the line instead.
 * (A "shrink" line that has shrunk is centred on where its full size would be.)
 */
function keepLine(block: TextBlock, box: Rect, layout: LabelLayout, height: number): TextBlock {
  const cut = { ...block, ...box }
  const [y, h] = alignSpan(block, box, layout, height)
  const moved = {
    top: box.y - y,
    middle: box.y + box.h / 2 - (y + h / 2),
    bottom: box.y + box.h - (y + h),
  }[block.valign]
  if (Math.abs(moved) <= MIN_BOX) return cut
  const { ascent, descent } = fontMetrics(block.font)
  const halfLine = ((ascent - descent) * block.size) / 2
  const centre = { top: y + halfLine, middle: y + h / 2, bottom: y + h - halfLine }[block.valign]
  const room = Math.min(box.h / 2, centre, height - centre)
  // The line's middle is off the label: no box on it holds the line there.
  if (room <= MIN_BOX) return cut
  return { ...cut, y: centre - room, h: 2 * room, valign: 'middle' }
}

/**
 * The layout redrawn on a `width` × `height` label: each block where it prints
 * there, pins kept. A block left with no room there is dropped.
 */
export function fitLayout(layout: LabelLayout, width: number, height: number): LabelLayout {
  if (layout.width === width && layout.height === height) return layout
  const blocks = layout.blocks.flatMap((block): Block[] => {
    const box = resolveBox(block, layout, width, height)
    if (!box) return []
    return block.type === 'text' ? [keepLine(block, box, layout, height)] : [{ ...block, ...box }]
  })
  return { ...layout, width, height, blocks }
}
