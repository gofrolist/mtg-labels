import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import { PDFGenerator } from '../PDFGenerator'

type Props = ComponentProps<typeof PDFGenerator>

/** One set selected on the default preset; tests override what they're about. */
const BASE_PROPS: Props = {
  selectedSetIds: ['set-1'],
  quantities: {},
  useCustomQuantity: false,
  templateId: 'avery5160',
  placeholders: 0,
}

/** Render PDFGenerator over BASE_PROPS; `rerender` takes overrides the same way. */
export function renderPDFGenerator(props: Partial<Props> = {}) {
  const result = render(<PDFGenerator {...BASE_PROPS} {...props} />)
  return {
    ...result,
    rerender: (next: Partial<Props>) => result.rerender(<PDFGenerator {...BASE_PROPS} {...next} />),
  }
}

export const pdfButton = () => screen.getByRole('button', { name: /pdf/i })
