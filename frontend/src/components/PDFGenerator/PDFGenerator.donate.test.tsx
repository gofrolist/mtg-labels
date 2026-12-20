import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { generatePDF } from '../../api/client'
import { pdfButton, renderPDFGenerator } from './__tests__/renderPDFGenerator'

vi.mock('../../api/client')

// The donate modal's chunk, settled by each test.
const chunk = vi.hoisted(() => ({ load: (): Promise<unknown> => Promise.resolve() }))
vi.mock('../../utils/chunkReload', () => ({ loadOptionalChunk: () => chunk.load() }))

describe('PDFGenerator and the donate modal chunk', () => {
  const download = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    download.mockClear()
    vi.mocked(generatePDF).mockResolvedValue(new Blob(['pdf']))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(download)
    URL.createObjectURL = vi.fn(() => 'blob:pdf')
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const generate = async (ms: number) => {
    renderPDFGenerator()
    fireEvent.click(pdfButton())
    await act(() => vi.advanceTimersByTimeAsync(ms))
  }

  it('downloads the PDF even while the chunk is still loading', async () => {
    chunk.load = () => new Promise(() => {})
    await generate(1500)
    expect(download).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/generating/i)).not.toBeInTheDocument()
  })

  it('downloads the PDF without the modal when the chunk fails', async () => {
    chunk.load = () => Promise.reject(new Error('gone'))
    await generate(500)
    expect(download).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
