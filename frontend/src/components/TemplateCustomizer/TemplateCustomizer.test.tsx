import { beforeAll, describe, it, expect, vi } from 'vitest'
import { render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TemplateCustomizer } from './TemplateCustomizer'
import { useCustomTemplates } from '../../hooks/useCustomTemplates'
import { useLabelLayouts } from '../../hooks/useLabelLayouts'
import type { CustomTemplateDimensions } from '../../types'
import { layoutOf, textBlock } from '../LabelLayoutEditor/testLayouts'
import { fontMetrics } from '../../utils/layoutEngine/fonts'

const cmTemplate: CustomTemplateDimensions = {
  pageWidth: 21,
  pageHeight: 29.7,
  columns: 3,
  rows: 7,
  labelWidth: 6.35,
  labelHeight: 3.81,
  horizontalGap: 0.25,
  verticalGap: 0,
  marginLeft: 0.7,
  marginTop: 1.5,
  unit: 'cm',
}

function renderCustomizer(customTemplate: CustomTemplateDimensions | null) {
  const { result } = renderHook(() => useCustomTemplates())
  const handlers = {
    onCustomTemplateChange: vi.fn(),
    onUseCustomTemplateChange: vi.fn(),
    onUseCustomQuantityChange: vi.fn(),
    onCropMarksChange: vi.fn(),
    onPlaceholdersChange: vi.fn(),
    onTemplateChange: vi.fn(),
  }
  render(
    <TemplateCustomizer
      isOpen
      customTemplate={customTemplate}
      useCustomTemplate={customTemplate !== null}
      useCustomQuantity={false}
      cropMarks={false}
      templateId={null}
      placeholders={0}
      customTemplatesApi={result.current}
      {...handlers}
    />
  )
  return handlers
}

// jsdom has no ResizeObserver; the preview only needs one to exist.
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
})

describe('TemplateCustomizer', () => {
  it('shows the minimum label height, and a warning below it', () => {
    renderCustomizer(cmTemplate)
    expect(screen.getByText('Minimum height: 1.52 cm')).toBeInTheDocument()
    expect(screen.queryByText(/past the bottom edge/)).not.toBeInTheDocument()
  })

  it('warns when the label is shorter than its content', () => {
    renderCustomizer({ ...cmTemplate, labelHeight: 1 })
    expect(
      screen.getByText(/Minimum height: 1\.52 cm\. .*past the bottom edge/)
    ).toBeInTheDocument()
  })

  it('shows a template stored in centimetres with cm selected', () => {
    renderCustomizer(cmTemplate)
    expect(screen.getByLabelText('Unit')).toHaveValue('cm')
  })

  it('converts the template when cm is picked', async () => {
    const user = userEvent.setup()
    const { onCustomTemplateChange } = renderCustomizer({
      ...cmTemplate,
      unit: 'mm',
      pageWidth: 210,
      pageHeight: 297,
    })
    await user.selectOptions(screen.getByLabelText('Unit'), 'cm')
    expect(onCustomTemplateChange).toHaveBeenCalledWith(
      expect.objectContaining({ unit: 'cm', pageWidth: 21, pageHeight: 29.7 })
    )
  })

  it('labels its switches by their text', async () => {
    const user = userEvent.setup()
    const { onUseCustomQuantityChange } = renderCustomizer(null)
    expect(screen.getByRole('checkbox', { name: 'Use Custom Template' })).not.toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: /Use Custom Quantity/ }))
    expect(onUseCustomQuantityChange).toHaveBeenCalledWith(true)
  })

  describe('with a saved layout selected', () => {
    // A one-line layout: the name's 11 pt line fills its box on a 0.6 in label, and still fits
    // (within 2%) down to 0.59 in.
    const garamond = fontMetrics('EBGaramondBold')
    const line = (garamond.ascent - garamond.descent) * 11
    const saved = layoutOf(
      [
        textBlock({
          id: 'name',
          text: '{short_name}',
          font: 'EBGaramondBold',
          size: 11,
          overflow: 'truncate',
          h: line / 43.2,
        }),
      ],
      { id: 'mine', name: 'Mine' }
    )
    const inches: CustomTemplateDimensions = { ...cmTemplate, labelWidth: 2.63, unit: 'in' }

    function renderWithLayout(labelHeight: number) {
      const templates = renderHook(() => useCustomTemplates()).result.current
      const layouts = renderHook(() => useLabelLayouts()).result.current
      render(
        <TemplateCustomizer
          isOpen
          customTemplate={{ ...inches, labelHeight }}
          useCustomTemplate
          useCustomQuantity={false}
          cropMarks={false}
          templateId={null}
          placeholders={0}
          customTemplatesApi={templates}
          labelLayoutsApi={{
            ...layouts,
            layouts: [saved],
            selectedId: saved.id,
            selectedLayout: saved,
          }}
          onCustomTemplateChange={vi.fn()}
          onUseCustomTemplateChange={vi.fn()}
          onUseCustomQuantityChange={vi.fn()}
          onCropMarksChange={vi.fn()}
          onPlaceholdersChange={vi.fn()}
          onTemplateChange={vi.fn()}
        />
      )
    }

    it('shows the height at which its text stops fitting its boxes', () => {
      renderWithLayout(0.6)
      expect(screen.getByText('Minimum height for this layout: 0.59 in')).toBeInTheDocument()
    })

    it('names the blocks whose text is taller than their box below it', () => {
      renderWithLayout(0.5)
      expect(
        screen.getByText(
          /Minimum height for this layout: 0\.59 in\. Text is taller than its box in \{short_name\}/
        )
      ).toBeInTheDocument()
    })
  })

  it('turns crop marks on from their switch', async () => {
    const user = userEvent.setup()
    const { onCropMarksChange } = renderCustomizer(null)
    const toggle = screen.getByRole('checkbox', { name: /Print Crop Marks/ })
    expect(toggle).not.toBeChecked()
    await user.click(toggle)
    expect(onCropMarksChange).toHaveBeenCalledWith(true)
  })

  it('shows the Label Layout card when label layouts are given', () => {
    const templates = renderHook(() => useCustomTemplates()).result.current
    const layouts = renderHook(() => useLabelLayouts()).result.current
    render(
      <TemplateCustomizer
        isOpen
        customTemplate={null}
        useCustomTemplate={false}
        useCustomQuantity={false}
        cropMarks={false}
        templateId="avery5160"
        placeholders={0}
        customTemplatesApi={templates}
        labelLayoutsApi={layouts}
        onCustomTemplateChange={vi.fn()}
        onUseCustomTemplateChange={vi.fn()}
        onUseCustomQuantityChange={vi.fn()}
        onCropMarksChange={vi.fn()}
        onPlaceholdersChange={vi.fn()}
        onTemplateChange={vi.fn()}
      />
    )
    expect(screen.getByText('Label Layout')).toBeInTheDocument()
    expect(screen.getByLabelText('Label layout')).toHaveValue('classic')
  })

  it('previews the preset when the custom template is on but empty', () => {
    const templates = renderHook(() => useCustomTemplates()).result.current
    const layouts = renderHook(() => useLabelLayouts()).result.current
    render(
      <TemplateCustomizer
        isOpen
        customTemplate={null}
        useCustomTemplate
        useCustomQuantity={false}
        cropMarks={false}
        templateId="avery5160"
        placeholders={0}
        customTemplatesApi={templates}
        labelLayoutsApi={layouts}
        onCustomTemplateChange={vi.fn()}
        onUseCustomTemplateChange={vi.fn()}
        onUseCustomQuantityChange={vi.fn()}
        onCropMarksChange={vi.fn()}
        onPlaceholdersChange={vi.fn()}
        onTemplateChange={vi.fn()}
      />
    )
    // Avery 5160 labels are 189 pt wide; the PDF prints these, not the editor's copy.
    expect(screen.getByRole('img', { name: 'Label preview' })).toHaveAttribute(
      'viewBox',
      expect.stringMatching(/^0 0 189 /)
    )
  })
})
