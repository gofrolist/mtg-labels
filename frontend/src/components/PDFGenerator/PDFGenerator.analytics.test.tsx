import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, waitFor } from '@testing-library/react'
import { ApiError, generatePDF } from '../../api/client'
import { track } from '../../utils/analytics'
import { presetToCustom } from '../../utils/templateUtils'
import { pdfButton, renderPDFGenerator } from './__tests__/renderPDFGenerator'

vi.mock('../../utils/analytics')
vi.mock('../../api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  generatePDF: vi.fn(),
}))

describe('PDFGenerator statistics', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    URL.createObjectURL = vi.fn(() => 'blob:pdf')
    URL.revokeObjectURL = vi.fn()
  })

  it('counts a PDF with what it used, but not the names in it', async () => {
    vi.mocked(generatePDF).mockResolvedValue(new Blob(['pdf']))
    renderPDFGenerator({
      selectedSetIds: ['a', 'b'],
      setNames: { a: 'My secret name' },
      renamedSetCount: 1,
      useCustomTemplate: true,
      customTemplate: presetToCustom('avery5160', 'in'),
    })
    fireEvent.click(pdfButton())
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith(
        'pdf_generated',
        expect.objectContaining({
          tab: 'sets',
          label_count: 2,
          selected_count: 2,
          template: 'custom',
          custom_template: true,
          custom_layout: false,
          renamed_set_count: 1,
        })
      )
    )
    expect(JSON.stringify(vi.mocked(track).mock.calls)).not.toContain('secret')
  })

  it('counts a failed PDF with its status', async () => {
    vi.mocked(generatePDF).mockRejectedValue(new ApiError(502, 'Scryfall is down'))
    renderPDFGenerator()
    fireEvent.click(pdfButton())
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith('pdf_failed', expect.objectContaining({ status: 502 }))
    )
    expect(track).not.toHaveBeenCalledWith('pdf_generated', expect.anything())
  })
})
