/** Block and layout builders for the editor's tests. */
import type { Block, IconBlock, LabelLayout, TextBlock } from '../../types/labelLayout'

export function textBlock(overrides: Partial<TextBlock> = {}): TextBlock {
  return {
    id: 't1',
    type: 'text',
    x: 0.1,
    y: 0.1,
    w: 0.5,
    h: 0.3,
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
    x: 0.7,
    y: 0.1,
    w: 0.2,
    h: 0.5,
    align: 'center',
    valign: 'middle',
    showWhen: [],
    locked: false,
    source: 'set_symbol',
    ...overrides,
  }
}

export function layoutOf(blocks: Block[], overrides: Partial<LabelLayout> = {}): LabelLayout {
  return { version: 1, id: 'test', name: 'Test', gap: 5, blocks, ...overrides }
}
