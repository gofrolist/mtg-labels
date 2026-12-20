import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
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
    download.mockReset()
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
    // In steps: React renders when each `act` ends, as it would between timers.
    for (let t = 0; t < ms; t += 100) await act(() => vi.advanceTimersByTimeAsync(100))
  }

  it('downloads the PDF even while the chunk is still loading', async () => {
    chunk.load = () => new Promise(() => {})
    await generate(1500)
    expect(download).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/generating/i)).not.toBeInTheDocument()
  })

  it('has the modal on the page before the PDF opens over it', async () => {
    chunk.load = () => import('../DonateModal')
    let shownFirst = false
    download.mockImplementation(() => {
      shownFirst = screen.queryByRole('dialog') !== null
    })
    await generate(1500)
    expect(download).toHaveBeenCalledTimes(1)
    expect(shownFirst).toBe(true)
  })

  it('shows the modal again if the page was reloaded on the way back, until it is closed', async () => {
    chunk.load = () => import('../DonateModal')
    await generate(1500)
    cleanup()

    renderPDFGenerator()
    await act(() => vi.advanceTimersByTimeAsync(100))
    fireEvent.click(screen.getByRole('button', { name: /close/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    cleanup()

    renderPDFGenerator()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('downloads the PDF without the modal when the chunk fails', async () => {
    chunk.load = () => Promise.reject(new Error('gone'))
    await generate(500)
    expect(download).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
