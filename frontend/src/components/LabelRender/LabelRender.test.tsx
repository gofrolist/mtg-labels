import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LabelRender } from './LabelRender'
import { classicLayout } from '../../utils/layoutEngine/classic'
import { LABEL_TEMPLATES } from '../../constants/templates'
import { labelFields } from '../../utils/layoutEngine/fields'

const template = LABEL_TEMPLATES.avery5160
const values = labelFields({ name: 'Duskmourn', code: 'dsk', released_at: '2024-09-27' }, 'sets')

describe('LabelRender', () => {
  it('draws the planned text in the planned fonts', () => {
    const { container } = render(
      <LabelRender
        layout={classicLayout(template)}
        width={189}
        height={72}
        values={values}
        scale={2}
      />
    )
    const svg = screen.getByRole('img', { name: 'Label preview' })
    expect(svg).toHaveAttribute('width', '378')
    expect(svg).toHaveAttribute('viewBox', '0 0 189 72')
    const texts = [...container.querySelectorAll('text')]
    expect(texts.map(t => t.textContent)).toEqual(['Duskmourn', 'DSK - September 2024'])
    expect(texts[0]).toHaveAttribute('font-family', 'EBGaramondBold')
    expect(texts[1]).toHaveAttribute('font-family', 'SourceSansProRegular')
    expect(Number(texts[0].getAttribute('x'))).toBeCloseTo(7.2, 6)
    expect(Number(texts[0].getAttribute('y'))).toBeCloseTo(19, 6)
    expect(Number(texts[1].getAttribute('y'))).toBeCloseTo(34, 6)
    expect(container.querySelector('image')).toBeNull()
    // Like the PDF: no ligatures, synthetic styles or inherited weight and style.
    expect(texts[0].style.fontVariantLigatures).toBe('none')
    expect(svg.style.fontSynthesis).toBe('none')
    expect(svg.style.fontWeight).toBe('normal')
    expect(svg.style.fontStyle).toBe('normal')
  })

  it('draws an icon it is given', () => {
    const layout = classicLayout(template)
    const { container } = render(
      <LabelRender
        layout={layout}
        width={189}
        height={72}
        values={values}
        icons={{ set_symbol: { uri: 'data:image/svg+xml,x', width: 10, height: 10 } }}
        scale={1}
      />
    )
    const image = container.querySelector('image')!
    expect(image).toHaveAttribute('href', 'data:image/svg+xml,x')
    // A square icon fills its box's height (shorter than its width), centred across it.
    const box = layout.blocks.find(block => block.id === 'set-symbol')!
    const size = box.h * 72
    expect(Number(image.getAttribute('x'))).toBeCloseTo(box.x * 189 + (box.w * 189 - size) / 2, 6)
    expect(Number(image.getAttribute('y'))).toBeCloseTo(box.y * 72, 6)
    expect(Number(image.getAttribute('width'))).toBeCloseTo(size, 6)
    expect(Number(image.getAttribute('height'))).toBeCloseTo(size, 6)
  })
})
