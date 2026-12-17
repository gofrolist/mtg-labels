import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { PDFGenerator } from '../../components/PDFGenerator/PDFGenerator'
import { generatePDF } from '../../api/client'

vi.mock('../../api/client')

// Mock URL.createObjectURL and URL.revokeObjectURL
globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-url')
globalThis.URL.revokeObjectURL = vi.fn()

describe('PDF Generation Integration', () => {
  let mockClick: ReturnType<typeof vi.fn>
  let createElementSpy: ReturnType<typeof vi.spyOn>
  let appendChildSpy: ReturnType<typeof vi.spyOn>
  let removeChildSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    if (createElementSpy) createElementSpy.mockRestore()
    if (appendChildSpy) appendChildSpy.mockRestore()
    if (removeChildSpy) removeChildSpy.mockRestore()
  })

  it('completes full PDF generation flow', async () => {
    const mockBlob = new Blob(['pdf content'], { type: 'application/pdf' })
    vi.mocked(generatePDF).mockResolvedValue(mockBlob)

    render(
      <PDFGenerator
        selectedSetIds={['set-1', 'set-2']}
        quantities={{}}
        useCustomQuantity={false}
        templateId="avery5160"
        placeholders={0}
      />
    )

    // Set up mocks after component has rendered
    mockClick = vi.fn()
    const originalCreateElement = document.createElement.bind(document)
    createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'a') {
        const link = originalCreateElement('a')
        link.click = mockClick as () => void
        return link
      }
      return originalCreateElement(tagName)
    })
    // Intercept only the download link: the donate modal is portaled into body.
    const appendChild = document.body.appendChild.bind(document.body)
    const removeChild = document.body.removeChild.bind(document.body)
    appendChildSpy = vi
      .spyOn(document.body, 'appendChild')
      .mockImplementation(<T extends Node>(node: T) =>
        node instanceof HTMLAnchorElement ? node : appendChild(node)
      )
    removeChildSpy = vi
      .spyOn(document.body, 'removeChild')
      .mockImplementation(<T extends Node>(node: T) =>
        node instanceof HTMLAnchorElement ? node : removeChild(node)
      )

    const button = screen.getByRole('button', { name: /pdf/i })
    fireEvent.click(button)

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith({
        setIds: ['set-1', 'set-2'],
        template: 'avery5160',
        placeholders: 0,
        customTemplate: undefined,
        viewMode: 'sets',
        cropMarks: false,
        labelLayout: null,
      })
    })

    await waitFor(() => {
      expect(createElementSpy).toHaveBeenCalledWith('a')
      expect(appendChildSpy).toHaveBeenCalled()
      expect(mockClick).toHaveBeenCalled()
      expect(removeChildSpy).toHaveBeenCalled()
    })

    // A successful download asks for a donation.
    expect(await screen.findByRole('dialog', { name: /thank you/i })).toBeInTheDocument()
  })

  it('shows error when placeholders are invalid', async () => {
    render(
      <PDFGenerator
        selectedSetIds={['set-1']}
        quantities={{}}
        useCustomQuantity={false}
        templateId="avery5160"
        placeholders={100}
      />
    )

    const button = screen.getByRole('button', { name: /pdf/i })
    fireEvent.click(button)

    await waitFor(() => {
      expect(screen.getByText(/placeholders must be/i)).toBeInTheDocument()
    })
  })
})
