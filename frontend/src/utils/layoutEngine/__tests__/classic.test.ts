// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { LabelGeometry, LabelLayout } from '../../../types/labelLayout'
import { classicLayout } from '../classic'
import { backendFixture, expectClose } from './fixtures'
import { validateLayout } from '../../layoutValidation'

const { templates, layouts, raritySymbolLayouts } = backendFixture<{
  templates: Record<string, LabelGeometry>
  layouts: Record<string, LabelLayout>
  raritySymbolLayouts: Record<string, LabelLayout>
}>('classic-layouts.json')

describe('classicLayout matches the backend', () => {
  it.each(Object.keys(templates))('%s', id => {
    expectClose(classicLayout(templates[id], false), layouts[id], 1e-9)
    expectClose(classicLayout(templates[id], true), raritySymbolLayouts[id], 1e-9)
  })
})

describe('classicLayout', () => {
  it.each([
    [1, 1, 5, 5],
    [45, 20, 7.2, 9.99],
    [2000, 2000, 2000, 2000],
    [60, 7.2, 0.01, 7.19],
  ])('stays valid on a %s × %s label with margins %s, %s', (w, h, mx, my) => {
    const layout = classicLayout({
      label_width: w,
      label_height: h,
      label_margin_x: mx,
      label_margin_y: my,
    })
    expect(layout.blocks.length).toBeGreaterThan(0)
    expect([layout.width, layout.height]).toEqual([w, h])
    expect(validateLayout(layout)).toEqual({ ok: true, layout })
  })
})
