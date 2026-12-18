import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { PdfPreviewPanel, type PreviewScope, type PreviewViews } from './PdfPreviewPanel'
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

const selected: GeneratePDFOptions = { ...request, setIds: ['a', 'b'], placeholders: 2 }
const both: PreviewViews = {
  selection: { labelCount: 2, request: selected, problem: null },
  sample: request,
}
const sampleOnly: PreviewViews = { selection: null, sample: request }

function Panel({ views, onClose = vi.fn() }: { views: PreviewViews; onClose?: () => void }) {
  const [scope, setScope] = useState<PreviewScope>('selection')
  return <PdfPreviewPanel views={views} scope={scope} onScopeChange={setScope} onClose={onClose} />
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
    const view = render(<Panel views={sampleOnly} />)
    expect(screen.getByRole('status')).toHaveTextContent('Generating PDF')
    expect(await screen.findByTitle('PDF preview')).toHaveAttribute('src', 'blob:pdf')
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute('href', 'blob:pdf')
    expect(generatePDF).toHaveBeenCalledWith(request)
    view.unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:pdf')
  })

  it('shows the error when the backend refuses', async () => {
    generatePDF.mockRejectedValue(new Error('Block 1: unknown field'))
    render(<Panel views={sampleOnly} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Block 1: unknown field')
  })

  it('goes back to the editor', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    const onClose = vi.fn()
    render(<Panel views={sampleOnly} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Back to editor' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('shows loading again, not the old PDF, when given a new request', async () => {
    generatePDF.mockResolvedValueOnce(new Blob(['a']))
    const view = render(<Panel views={sampleOnly} />)
    await screen.findByTitle('PDF preview')
    generatePDF.mockReturnValueOnce(new Promise(() => {}))
    view.rerender(<Panel views={{ ...sampleOnly, sample: { ...request } }} />)
    expect(screen.getByRole('status')).toHaveTextContent('Generating PDF')
    expect(screen.queryByTitle('PDF preview')).toBeNull()
    expect(generatePDF).toHaveBeenCalledTimes(2)
  })

  it('shows the selected labels first, and the edited label on request', async () => {
    generatePDF.mockImplementation(() => Promise.resolve(new Blob(['%PDF'])))
    render(<Panel views={both} />)
    expect(screen.getByRole('heading')).toHaveTextContent('2 selected labels with this layout')
    expect(generatePDF).toHaveBeenLastCalledWith(selected)
    await screen.findByTitle('PDF preview')

    await userEvent.click(screen.getByRole('button', { name: 'This label' }))
    expect(screen.getByRole('heading')).toHaveTextContent('The label you are editing')
    expect(generatePDF).toHaveBeenLastCalledWith(request)
    await screen.findByTitle('PDF preview')
  })

  it('sends each request once, however often the view is switched', async () => {
    const finish: ((blob: Blob) => void)[] = []
    generatePDF.mockImplementation(() => new Promise(resolve => finish.push(resolve)))
    vi.mocked(URL.createObjectURL).mockReturnValueOnce('blob:mine').mockReturnValueOnce('blob:this')
    const view = render(<Panel views={both} />)
    await userEvent.click(screen.getByRole('button', { name: 'This label' }))
    // The selection's PDF arrives while the other view shows: it must not replace it.
    await act(async () => finish[0](new Blob(['mine'])))
    expect(screen.queryByTitle('PDF preview')).toBeNull()
    await act(async () => finish[1](new Blob(['this'])))
    expect(screen.getByTitle('PDF preview')).toHaveAttribute('src', 'blob:this')

    await userEvent.click(screen.getByRole('button', { name: 'My labels' }))
    expect(screen.getByTitle('PDF preview')).toHaveAttribute('src', 'blob:mine')
    expect(generatePDF).toHaveBeenCalledTimes(2)
    view.unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mine')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:this')
  })

  it('sends a failed request again when its view is opened again', async () => {
    generatePDF.mockRejectedValueOnce(new Error('Too many requests'))
    generatePDF.mockImplementation(() => Promise.resolve(new Blob(['%PDF'])))
    render(<Panel views={both} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests')
    await userEvent.click(screen.getByRole('button', { name: 'This label' }))
    await userEvent.click(screen.getByRole('button', { name: 'My labels' }))
    expect(await screen.findByTitle('PDF preview')).toBeInTheDocument()
    expect(generatePDF).toHaveBeenCalledTimes(3)
  })

  it('shows a resent request as loading, not its old error', async () => {
    generatePDF.mockRejectedValueOnce(new Error('Too many requests'))
    generatePDF.mockReturnValue(new Promise(() => {}))
    render(<Panel views={both} />)
    await screen.findByRole('alert')
    await userEvent.click(screen.getByRole('button', { name: 'This label' }))
    await userEvent.click(screen.getByRole('button', { name: 'My labels' }))
    expect(screen.getByRole('status')).toHaveTextContent('Generating PDF')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows each PDF in its own frame, so switching adds no browser history', async () => {
    generatePDF.mockImplementation(() => Promise.resolve(new Blob(['%PDF'])))
    vi.mocked(URL.createObjectURL).mockReturnValueOnce('blob:mine').mockReturnValueOnce('blob:this')
    render(<Panel views={both} />)
    await screen.findByTitle('PDF preview')
    await userEvent.click(screen.getByRole('button', { name: 'This label' }))
    const frame = await screen.findByTitle('PDF preview')
    await userEvent.click(screen.getByRole('button', { name: 'My labels' }))
    expect(screen.getByTitle('PDF preview')).not.toBe(frame)
  })

  it("says why a selection can't be printed instead of sending it", () => {
    render(
      <Panel views={{ ...both, selection: { ...both.selection!, problem: 'Too many labels.' } }} />
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Too many labels.')
    expect(generatePDF).not.toHaveBeenCalled()
  })

  it('has no switch with only one view', () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    const view = render(<Panel views={sampleOnly} />)
    expect(screen.queryByRole('button', { name: 'My labels' })).toBeNull()
    view.unmount()
    render(<Panel views={{ ...both, sample: null }} />)
    expect(screen.queryByRole('button', { name: 'This label' })).toBeNull()
    expect(generatePDF).toHaveBeenLastCalledWith(selected)
  })
})
