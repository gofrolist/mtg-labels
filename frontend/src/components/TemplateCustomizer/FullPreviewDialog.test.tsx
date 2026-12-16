import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FullPreviewDialog } from './FullPreviewDialog'
import type { CustomTemplateDimensions } from '../../types'

const template: CustomTemplateDimensions = {
  pageWidth: 8.5,
  pageHeight: 11,
  columns: 3,
  rows: 10,
  labelWidth: 2.625,
  labelHeight: 1,
  horizontalGap: 0.125,
  verticalGap: 0,
  marginLeft: 0.1875,
  marginTop: 0.5,
  unit: 'in',
}

describe('FullPreviewDialog', () => {
  it('is a labelled modal dialog that takes focus and closes on Escape', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <FullPreviewDialog template={template} placeholders={0} totalLabels={30} onClose={onClose} />
    )

    const dialog = screen.getByRole('dialog', { name: /Page preview: 30 labels/ })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes from the Close button and the backdrop, not from the panel', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <FullPreviewDialog template={template} placeholders={0} totalLabels={30} onClose={onClose} />
    )

    await user.click(screen.getByRole('heading', { name: /Page preview/ }))
    expect(onClose).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('dialog'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
