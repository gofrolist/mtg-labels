import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent, waitFor } from '@testing-library/react'
import { generatePDF } from '../../api/client'
import { pdfButton, renderPDFGenerator } from './__tests__/renderPDFGenerator'

vi.mock('../../api/client')
globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock')
globalThis.URL.revokeObjectURL = vi.fn()

const pdfBlob = () => new Blob(['x'], { type: 'application/pdf' })

describe('PDFGenerator matrix axes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('passes resolved letters to generatePDF', async () => {
    vi.mocked(generatePDF).mockResolvedValue(pdfBlob())
    renderPDFGenerator({ viewMode: 'matrix', alphabet: { mode: 'custom', customInput: 'A-C' } })
    fireEvent.click(pdfButton())

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith(
        expect.objectContaining({ letters: ['A', 'B', 'C'], viewMode: 'sets' })
      )
    })
  })

  it('passes divider types to generatePDF', async () => {
    vi.mocked(generatePDF).mockResolvedValue(pdfBlob())
    renderPDFGenerator({ viewMode: 'matrix', selectedTypeIds: ['White:Creature', 'Blue:Instant'] })
    fireEvent.click(pdfButton())

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith(
        expect.objectContaining({
          dividerTypes: ['White:Creature', 'Blue:Instant'],
          viewMode: 'sets',
        })
      )
    })
  })

  it('passes rarities to generatePDF', async () => {
    vi.mocked(generatePDF).mockResolvedValue(pdfBlob())
    renderPDFGenerator({ viewMode: 'matrix', rarities: ['rare', 'mythic'] })
    fireEvent.click(pdfButton())

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith(
        expect.objectContaining({ rarities: ['rare', 'mythic'], viewMode: 'sets' })
      )
    })
  })

  it('leaves rarities out of the plain Sets tab', async () => {
    vi.mocked(generatePDF).mockResolvedValue(pdfBlob())
    renderPDFGenerator({ viewMode: 'sets', rarities: ['rare'] })
    fireEvent.click(pdfButton())

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith(expect.objectContaining({ rarities: undefined }))
    })
  })

  it('expands the matrix sets by their custom quantities', async () => {
    // The matrix prints set labels, so `quantities` is keyed by set id here —
    // not by the "Color:Type" ids the divider axis uses.
    vi.mocked(generatePDF).mockResolvedValue(pdfBlob())
    renderPDFGenerator({
      selectedSetIds: ['set-1', 'set-2'],
      viewMode: 'matrix',
      quantities: { 'set-1': 3 },
      useCustomQuantity: true,
      selectedTypeIds: ['White:Creature'],
    })
    fireEvent.click(pdfButton())

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith(
        expect.objectContaining({ setIds: ['set-1', 'set-1', 'set-1', 'set-2'] })
      )
    })
  })

  it('counts custom set quantities against the label cap', () => {
    // 1 set at quantity 200 x 3 letters = 600 items, over the cap. A map that
    // does not resolve the set id would count 3 and wave this through.
    renderPDFGenerator({
      viewMode: 'matrix',
      quantities: { 'set-1': 200 },
      useCustomQuantity: true,
      alphabet: { mode: 'custom', customInput: 'A-C' },
    })
    expect(pdfButton()).toBeDisabled()
    expect(screen.getByText(/600 labels, over the 500 maximum/i)).toBeInTheDocument()
  })

  it('omits the divider axes in the plain sets view', async () => {
    vi.mocked(generatePDF).mockResolvedValue(pdfBlob())
    renderPDFGenerator({
      viewMode: 'sets',
      alphabet: { mode: 'all', customInput: '' },
      selectedTypeIds: ['White:Creature'],
    })
    fireEvent.click(pdfButton())

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith(
        expect.objectContaining({ letters: undefined, dividerTypes: undefined })
      )
    })
  })

  it('disables the button when the custom spec is invalid', () => {
    renderPDFGenerator({ viewMode: 'matrix', alphabet: { mode: 'custom', customInput: 'Z-A' } })
    expect(pdfButton()).toBeDisabled()
  })

  it('does not block the types view when the custom spec is invalid', () => {
    renderPDFGenerator({
      selectedSetIds: [],
      selectedTypeIds: ['White:Creature'],
      viewMode: 'types',
      alphabet: { mode: 'custom', customInput: 'Z-A' },
    })
    expect(pdfButton()).toBeEnabled()
  })

  it('disables the button and explains when the matrix exceeds the cap', () => {
    // 100 sets x 3 letters x 2 types = 600 label items, over the 500 maximum.
    renderPDFGenerator({
      selectedSetIds: Array.from({ length: 100 }, (_, i) => `set-${i}`),
      viewMode: 'matrix',
      alphabet: { mode: 'custom', customInput: 'A-C' },
      selectedTypeIds: ['White:Creature', 'Blue:Instant'],
    })
    expect(pdfButton()).toBeDisabled()
    expect(screen.getByText(/600 labels, over the 500 maximum/i)).toBeInTheDocument()
  })

  it('counts rarities toward the cap', () => {
    // 50 sets x 3 letters x 4 rarities = 600 label items; 150 without rarities.
    renderPDFGenerator({
      selectedSetIds: Array.from({ length: 50 }, (_, i) => `set-${i}`),
      viewMode: 'matrix',
      alphabet: { mode: 'custom', customInput: 'A-C' },
      rarities: ['common', 'uncommon', 'rare', 'mythic'],
    })
    expect(pdfButton()).toBeDisabled()
    expect(screen.getByText(/600 labels, over the 500 maximum/i)).toBeInTheDocument()
  })

  it('does not call generatePDF when over the label cap', () => {
    renderPDFGenerator({
      selectedSetIds: Array.from({ length: 200 }, (_, i) => `set-${i}`),
      viewMode: 'matrix',
      alphabet: { mode: 'all', customInput: '' },
    })
    fireEvent.click(pdfButton())
    expect(generatePDF).not.toHaveBeenCalled()
  })

  it('allows a selection of exactly the maximum label count', () => {
    // 100 sets x 5 letters (A-E) = 500 = the maximum, so still allowed.
    renderPDFGenerator({
      selectedSetIds: Array.from({ length: 100 }, (_, i) => `set-${i}`),
      viewMode: 'matrix',
      alphabet: { mode: 'custom', customInput: 'A-E' },
    })
    expect(pdfButton()).toBeEnabled()
  })
})
