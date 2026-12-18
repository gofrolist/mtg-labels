import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PdfPreviewPanel } from './PdfPreviewPanel'
import type { GeneratePDFOptions } from '../../api/client'

const generatePDF = vi.fn()
vi.mock('../../api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  generatePDF: (options: GeneratePDFOptions) => generatePDF(options),
}))

const request: GeneratePDFOptions = {
  viewMode: 'sets',
  setIds: ['s'],
  template: 'avery5160',
  placeholders: 0,
}

const originalCreate = URL.createObjectURL
const originalRevoke = URL.revokeObjectURL
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:pdf')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  URL.createObjectURL = originalCreate
  URL.revokeObjectURL = originalRevoke
  generatePDF.mockReset()
})

describe('PdfPreviewPanel', () => {
  it('shows the PDF the backend returns', async () => {
    generatePDF.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }))
    const view = render(<PdfPreviewPanel request={request} onClose={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Generating PDF')
    expect(await screen.findByTitle('PDF preview')).toHaveAttribute('src', 'blob:pdf')
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute('href', 'blob:pdf')
    expect(generatePDF).toHaveBeenCalledWith(request)
    view.unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:pdf')
  })

  it('shows the error when the backend refuses', async () => {
    generatePDF.mockRejectedValue(new Error('Block 1: unknown field'))
    render(<PdfPreviewPanel request={request} onClose={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Block 1: unknown field')
  })

  it('goes back to the editor', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    const onClose = vi.fn()
    render(<PdfPreviewPanel request={request} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Back to editor' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('shows loading again, not the old PDF, when given a new request', async () => {
    generatePDF.mockResolvedValueOnce(new Blob(['a']))
    const view = render(<PdfPreviewPanel request={request} onClose={vi.fn()} />)
    await screen.findByTitle('PDF preview')
    generatePDF.mockReturnValueOnce(new Promise(() => {}))
    view.rerender(<PdfPreviewPanel request={{ ...request }} onClose={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Generating PDF')
    expect(screen.queryByTitle('PDF preview')).toBeNull()
    expect(generatePDF).toHaveBeenCalledTimes(2)
  })
})
