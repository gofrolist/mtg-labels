import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { PDFGenerator } from './PDFGenerator'
import { generatePDF } from '../../api/client'
import { presetToCustom } from '../../utils/templateUtils'

vi.mock('../../api/client')

describe('PDFGenerator', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders generate button', () => {
    render(
      <PDFGenerator
        selectedSetIds={[]}
        quantities={{}}
        useCustomQuantity={false}
        templateId="avery5160"
        placeholders={0}
      />
    )
    expect(screen.getByRole('button', { name: /pdf/i })).toBeInTheDocument()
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

  it('drops an error once the input it was about changes', async () => {
    const props = {
      selectedSetIds: ['set-1'],
      quantities: {},
      useCustomQuantity: false,
      templateId: 'avery5160',
    }
    const { rerender } = render(<PDFGenerator {...props} placeholders={100} />)
    fireEvent.click(screen.getByRole('button', { name: /pdf/i }))
    expect(await screen.findByText(/placeholders must be/i)).toBeInTheDocument()

    rerender(<PDFGenerator {...props} placeholders={2} />)
    expect(screen.queryByText(/placeholders must be/i)).not.toBeInTheDocument()
  })

  it('drops a failed request error when the selection changes, not before', async () => {
    vi.mocked(generatePDF).mockRejectedValue(new Error('Scryfall is down'))
    const props = { quantities: {}, useCustomQuantity: false, templateId: 'avery5160' }
    const { rerender } = render(
      <PDFGenerator {...props} selectedSetIds={['set-1']} placeholders={0} />
    )
    fireEvent.click(screen.getByRole('button', { name: /pdf/i }))
    expect(await screen.findByText('Scryfall is down')).toBeInTheDocument()

    // Same inputs on a re-render: still relevant.
    rerender(<PDFGenerator {...props} selectedSetIds={['set-1']} placeholders={0} />)
    expect(screen.getByText('Scryfall is down')).toBeInTheDocument()

    rerender(<PDFGenerator {...props} selectedSetIds={['set-1', 'set-2']} placeholders={0} />)
    expect(screen.queryByText('Scryfall is down')).not.toBeInTheDocument()
  })

  it('calls generatePDF when sets are selected', async () => {
    const mockBlob = new Blob(['pdf content'], { type: 'application/pdf' })
    vi.mocked(generatePDF).mockResolvedValue(mockBlob)

    render(
      <PDFGenerator
        selectedSetIds={['set-1']}
        quantities={{}}
        useCustomQuantity={false}
        templateId="avery5160"
        placeholders={0}
      />
    )

    const button = screen.getByRole('button', { name: /pdf/i })
    fireEvent.click(button)

    await waitFor(() => {
      expect(generatePDF).toHaveBeenCalledWith({
        setIds: ['set-1'],
        template: 'avery5160',
        placeholders: 0,
        customTemplate: undefined,
        viewMode: 'sets',
      })
    })
  })

  it('shows loading state during generation', async () => {
    const mockBlob = new Blob(['pdf content'], { type: 'application/pdf' })
    let resolvePromise: (value: Blob) => void
    const promise = new Promise<Blob>(resolve => {
      resolvePromise = resolve
    })
    vi.mocked(generatePDF).mockReturnValue(promise)

    render(
      <PDFGenerator
        selectedSetIds={['set-1']}
        quantities={{}}
        useCustomQuantity={false}
        templateId="avery5160"
        placeholders={0}
      />
    )

    const button = screen.getByRole('button', { name: /pdf/i })
    fireEvent.click(button)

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
    render(
      <PDFGenerator
        selectedSetIds={['set-1']}
        quantities={{}}
        useCustomQuantity={false}
        templateId={null}
        placeholders={0}
        useCustomTemplate
        customTemplate={{ ...presetToCustom('avery5160', 'in'), columns: 0 }}
      />
    )
    expect(screen.getByRole('button', { name: /pdf/i })).toBeDisabled()
    expect(screen.getByText(/Custom template: Columns must be a whole number/)).toBeInTheDocument()
    expect(generatePDF).not.toHaveBeenCalled()
  })

  it('ignores an invalid custom template that is switched off', () => {
    render(
      <PDFGenerator
        selectedSetIds={['set-1']}
        quantities={{}}
        useCustomQuantity={false}
        templateId="avery5160"
        placeholders={0}
        useCustomTemplate={false}
        customTemplate={{ ...presetToCustom('avery5160', 'in'), columns: 0 }}
      />
    )
    expect(screen.getByRole('button', { name: /pdf/i })).toBeEnabled()
  })
})
