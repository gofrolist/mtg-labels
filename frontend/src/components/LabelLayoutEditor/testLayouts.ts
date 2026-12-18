/**
 * Block and layout builders for the editor's tests. Layouts are drawn on a 100 × 100 pt label
 * (`TEST_LABEL`), so a block's points read as percent of it.
 */
import type { Block, IconBlock, LabelLayout, TextBlock } from '../../types/labelLayout'

export function textBlock(overrides: Partial<TextBlock> = {}): TextBlock {
  return {
    id: 't1',
    type: 'text',
    x: 10,
    y: 10,
    w: 50,
    h: 30,
    pinX: 'left',
    pinY: 'top',
    align: 'left',
    valign: 'top',
    showWhen: [],
    locked: false,
    text: '{name}',
    fallbacks: [],
    font: 'SourceSansProRegular',
    size: 10,
    minSize: 6,
    uppercase: false,
    overflow: 'shrink',
    lineHeight: 1.2,
    avoid: true,
    ...overrides,
  }
}

export function iconBlock(overrides: Partial<IconBlock> = {}): IconBlock {
  return {
    id: 'i1',
    type: 'icon',
    x: 70,
    y: 10,
    w: 20,
    h: 50,
    pinX: 'left',
    pinY: 'top',
    align: 'center',
    valign: 'middle',
    showWhen: [],
    locked: false,
    source: 'set_symbol',
    ...overrides,
  }
}

export const TEST_LABEL = { width: 100, height: 100, marginX: 8, marginY: 6 } as const

export function layoutOf(blocks: Block[], overrides: Partial<LabelLayout> = {}): LabelLayout {
  return { version: 2, id: 'test', name: 'Test', ...TEST_LABEL, gap: 5, blocks, ...overrides }
}
