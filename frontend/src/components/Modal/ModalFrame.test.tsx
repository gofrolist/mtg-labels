import { describe, it, expect, vi } from 'vitest'
import { useRef } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ModalFrame } from './ModalFrame'
import { DonateModal } from '../DonateModal'

function Frame({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null)
  return (
    <ModalFrame dialogRef={dialogRef} onClose={onClose} labelledBy="t" panelClassName="">
      <h2 id="t">Title</h2>
      <input aria-label="Field" />
    </ModalFrame>
  )
}

describe('ModalFrame', () => {
  it('closes on a backdrop click, not on a click in the panel', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Frame onClose={onClose} />)

    await user.click(screen.getByLabelText('Field'))
    expect(onClose).not.toHaveBeenCalled()

    await user.click(screen.getByRole('dialog', { name: 'Title' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('stays open when a drag starts in the panel and ends on the backdrop', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Frame onClose={onClose} />)

    await user.pointer([
      { target: screen.getByLabelText('Field'), keys: '[MouseLeft>]' },
      { target: screen.getByRole('dialog'), keys: '[/MouseLeft]' },
    ])

    expect(onClose).not.toHaveBeenCalled()
  })

  it('applies to the donate modal too', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<DonateModal onClose={onClose} onDonate={vi.fn()} />)

    await user.pointer([
      { target: screen.getByText(/consider supporting/), keys: '[MouseLeft>]' },
      { target: screen.getByRole('dialog', { name: 'Thank You!' }), keys: '[/MouseLeft]' },
    ])
    expect(onClose).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('DonateModal', () => {
  it('carries its images inline, so opening the PDF on iOS cannot cancel them', () => {
    render(<DonateModal onClose={vi.fn()} onDonate={vi.fn()} />)

    expect(screen.getByAltText(/venmo/i)).toHaveAttribute(
      'src',
      expect.stringMatching(/^data:image\/webp/)
    )
    expect(screen.getByAltText(/paypal/i)).toHaveAttribute(
      'src',
      expect.stringMatching(/^data:image\/gif/)
    )
  })
})
