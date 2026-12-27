import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent, waitFor } from '@testing-library/react'
import { generatePDF } from '../../api/client'
import type { LabelLayout } from '../../types/labelLayout'
import { presetToCustom } from '../../utils/templateUtils'
import { pdfButton, renderPDFGenerator } from './__tests__/renderPDFGenerator'

vi.mock('../../api/client')

describe('PDFGenerator', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders generate button', () => {
    renderPDFGenerator({ selectedSetIds: [] })
    expect(pdfButton()).toBeInTheDocument()
  })

  it('survives a browser translating the page', async () => {
    vi.mocked(generatePDF).mockReturnValue(new Promise(() => {}))
    renderPDFGenerator()
    const button = pdfButton()
    // Google Translate moves each text node into <font> elements of its own.
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT)
    const texts: Node[] = []
    while (walker.nextNode()) texts.push(walker.currentNode)
    for (const text of texts) {
      const font = document.createElement('font')
      text.parentNode!.replaceChild(font, text)
      font.append(text)
    }

    fireEvent.click(button)
    expect(await screen.findByText('Generating PDF…')).toBeInTheDocument()
  })

  it('shows error when placeholders are invalid', async () => {
    renderPDFGenerator({ placeholders: 100 })
    fireEvent.click(pdfButton())
    await waitFor(() => {
      expect(screen.getByText(/placeholders must be/i)).toBeInTheDocument()
    })
  })

  it('drops an error once the input it was about changes', async () => {
    const { rerender } = renderPDFGenerator({ placeholders: 100 })
    fireEvent.click(pdfButton())
    expect(await screen.findByText(/placeholders must be/i)).toBeInTheDocument()

    rerender({ placeholders: 2 })
    expect(screen.queryByText(/placeholders must be/i)).not.toBeInTheDocument()
  })

  it('drops a failed request error when the selection changes, not before', async () => {
    vi.mocked(generatePDF).mockRejectedValue(new Error('Scryfall is down'))
    const { rerender } = renderPDFGenerator()
    fireEvent.click(pdfButton())
    expect(await screen.findByText('Scryfall is down')).toBeInTheDocument()

    // Same inputs on a re-render: still relevant.
    rerender({})
    expect(screen.getByText('Scryfall is down')).toBeInTheDocument()

    rerender({ selectedSetIds: ['set-1', 'set-2'] })
    expect(screen.queryByText('Scryfall is down')).not.toBeInTheDocument()
  })

  it('calls generatePDF when sets are selected', async () => {
    const mockBlob = new Blob(['pdf content'], { type: 'application/pdf' })
    vi.mocked(generatePDF).mockResolvedValue(mockBlob)

    renderPDFGenerator()
    fireEvent.click(pdfButton())

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith({
        setIds: ['set-1'],
        template: 'avery5160',
        placeholders: 0,
        customTemplate: undefined,
        viewMode: 'sets',
        cropMarks: false,
        labelLayout: null,
      })
    })
  })

  it('prints with the chosen label layout', async () => {
    vi.mocked(generatePDF).mockResolvedValue(new Blob(['pdf']))
    const labelLayout: LabelLayout = {
      version: 2,
      id: 'mine',
      name: 'Mine',
      width: 189,
      height: 72,
      marginX: 7.2,
      marginY: 8,
      gap: 5,
      blocks: [],
    }

    renderPDFGenerator({ labelLayout })
    fireEvent.click(pdfButton())

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith(expect.objectContaining({ labelLayout }))
    })
  })

  it.each(['sets', 'types'] as const)('asks for crop marks in the %s view', async viewMode => {
    vi.mocked(generatePDF).mockResolvedValue(new Blob(['pdf']))

    renderPDFGenerator({ viewMode, selectedTypeIds: ['White:Creature'], cropMarks: true })
    fireEvent.click(pdfButton())

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith(
        expect.objectContaining({ viewMode, cropMarks: true })
      )
    })
  })

  it('shows loading state during generation', async () => {
    const mockBlob = new Blob(['pdf content'], { type: 'application/pdf' })
    let resolvePromise: (value: Blob) => void
    const promise = new Promise<Blob>(resolve => {
      resolvePromise = resolve
    })
    vi.mocked(generatePDF).mockReturnValue(promise)

    renderPDFGenerator()
    fireEvent.click(pdfButton())

    await waitFor(() => {
      expect(screen.getByText(/generating/i)).toBeInTheDocument()
    })

    resolvePromise!(mockBlob)
    await waitFor(() => {
      expect(screen.queryByText(/generating/i)).not.toBeInTheDocument()
    })
  })
})

describe('PDFGenerator with an invalid custom template', () => {
  it('disables the button and says why, without calling the API', () => {
    renderPDFGenerator({
      templateId: null,
      useCustomTemplate: true,
      customTemplate: { ...presetToCustom('avery5160', 'in'), columns: 0 },
    })
    expect(pdfButton()).toBeDisabled()
    expect(screen.getByText(/Custom template: Columns must be a whole number/)).toBeInTheDocument()
    expect(generatePDF).not.toHaveBeenCalled()
  })

  it('says why even after a failed request on the preset', async () => {
    vi.mocked(generatePDF).mockRejectedValueOnce(new Error('Scryfall is down'))
    const { rerender } = renderPDFGenerator()
    fireEvent.click(pdfButton())
    expect(await screen.findByText('Scryfall is down')).toBeInTheDocument()

    rerender({
      templateId: null,
      useCustomTemplate: true,
      customTemplate: { ...presetToCustom('avery5160', 'in'), columns: 0 },
    })
    expect(screen.getByText(/Custom template: Columns must be a whole number/)).toBeInTheDocument()
    expect(screen.queryByText('Scryfall is down')).not.toBeInTheDocument()
  })

  it('ignores an invalid custom template that is switched off', () => {
    renderPDFGenerator({
      useCustomTemplate: false,
      customTemplate: { ...presetToCustom('avery5160', 'in'), columns: 0 },
    })
    expect(pdfButton()).toBeEnabled()
  })
})
