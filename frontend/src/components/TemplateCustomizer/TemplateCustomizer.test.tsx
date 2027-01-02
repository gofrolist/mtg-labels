import { beforeAll, describe, it, expect, vi } from 'vitest'
import { render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TemplateCustomizer } from './TemplateCustomizer'
import { useCustomTemplates } from '../../hooks/useCustomTemplates'
import { useLabelLayouts } from '../../hooks/useLabelLayouts'
import type { CustomTemplateDimensions } from '../../types'
import type { LabelLayout } from '../../types/labelLayout'
import { LABEL_TEMPLATES } from '../../constants/templates'
import { classicLayout } from '../../utils/layoutEngine/classic'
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
  it('lists the panels in the order they stack on a phone', () => {
    const { result: templates } = renderHook(() => useCustomTemplates())
    const { result: layouts } = renderHook(() => useLabelLayouts())
    render(
      <TemplateCustomizer
        isOpen
        customTemplate={null}
        useCustomTemplate={false}
        useCustomQuantity={false}
        cropMarks={false}
        templateId="avery5160"
        placeholders={0}
        customTemplatesApi={templates.current}
        labelLayoutsApi={layouts.current}
        onCustomTemplateChange={vi.fn()}
        onUseCustomTemplateChange={vi.fn()}
        onUseCustomQuantityChange={vi.fn()}
        onCropMarksChange={vi.fn()}
        onPlaceholdersChange={vi.fn()}
        onTemplateChange={vi.fn()}
      />
    )
    expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent?.trim())).toEqual([
      'Template',
      'Page Size',
      'Page Margins',
      'Label Layout',
      'Grid Layout',
      'Label Size',
      'Page Preview',
    ])
  })

  it('shows the minimum label height, and a warning below it', () => {
    renderCustomizer(cmTemplate)
    // Where Classic's date line reaches the edge: 35.7 pt on a custom template.
    expect(screen.getByText('Minimum height for this layout: 1.26 cm')).toBeInTheDocument()
    expect(screen.queryByText(/past the label's edge/)).not.toBeInTheDocument()
  })

  it('warns when the label is shorter than its content', () => {
    renderCustomizer({ ...cmTemplate, labelHeight: 1 })
    expect(
      screen.getByText(/Minimum height for this layout: 1\.26 cm\. .*past the label's edge/)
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

  it.each([
    ['dymo-30252', true],
    ['avery5160', false],
  ])('says how to print a label printer roll: %s', (id, shown) => {
    const templates = renderHook(() => useCustomTemplates()).result.current
    render(
      <TemplateCustomizer
        isOpen
        customTemplate={null}
        useCustomTemplate={false}
        useCustomQuantity={false}
        cropMarks={false}
        templateId={id}
        placeholders={0}
        customTemplatesApi={templates}
        onCustomTemplateChange={vi.fn()}
        onUseCustomTemplateChange={vi.fn()}
        onUseCustomQuantityChange={vi.fn()}
        onCropMarksChange={vi.fn()}
        onPlaceholdersChange={vi.fn()}
        onTemplateChange={vi.fn()}
      />
    )
    expect(screen.queryAllByText(/One label per page/)).toHaveLength(shown ? 1 : 0)
  })

  it.each(Object.keys(LABEL_TEMPLATES))('shows one minimum for Classic and its copy: %s', id => {
    const templates = renderHook(() => useCustomTemplates()).result.current
    const layouts = renderHook(() => useLabelLayouts()).result.current
    const copy = { ...classicLayout(LABEL_TEMPLATES.avery5160), id: 'copy', name: 'Copy' }
    const hintWith = (selected: LabelLayout | null) => {
      const { unmount } = render(
        <TemplateCustomizer
          isOpen
          customTemplate={null}
          useCustomTemplate={false}
          useCustomQuantity={false}
          cropMarks={false}
          templateId={id}
          placeholders={0}
          customTemplatesApi={templates}
          labelLayoutsApi={{
            ...layouts,
            layouts: [copy],
            selectedId: selected?.id ?? 'classic',
            selectedLayout: selected,
          }}
          onCustomTemplateChange={vi.fn()}
          onUseCustomTemplateChange={vi.fn()}
          onUseCustomQuantityChange={vi.fn()}
          onCropMarksChange={vi.fn()}
          onPlaceholdersChange={vi.fn()}
          onTemplateChange={vi.fn()}
        />
      )
      const hint = screen.getByText(/Minimum height for this layout/).textContent
      unmount()
      return hint
    }
    const classic = hintWith(null)
    expect(classic).not.toMatch(/Shorter labels/)
    expect(hintWith(copy)).toBe(classic)
  })

  describe('with a saved layout selected', () => {
    // Drawn on Avery 5160 (189 × 72 pt): the name pinned to the top, the code to the bottom.
    // On a shorter label the code moves up; placed so its ink meets the name's at 36 pt (0.5 in).
    const garamond = fontMetrics('EBGaramondBold')
    const line = (garamond.ascent - garamond.descent) * 11
    const inkTop = (garamond.ascent - garamond.capHeight) * 11
    const block = { font: 'EBGaramondBold' as const, size: 11, overflow: 'truncate' as const }
    const saved = layoutOf(
      [
        textBlock({ ...block, id: 'name', text: '{short_name}', y: 7.2, h: 20 }),
        textBlock({
          ...block,
          id: 'code',
          text: '{code}',
          y: 43.2 + line - inkTop,
          h: 14.4,
          pinY: 'bottom',
        }),
      ],
      { id: 'mine', name: 'Mine', width: 189, height: 72, marginX: 7.2, marginY: 7.2 }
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

    it('shows the height below which its lines run into each other', () => {
      renderWithLayout(0.5)
      expect(screen.getByText('Minimum height for this layout: 0.5 in')).toBeInTheDocument()
    })

    it('names the lines that run into each other below it', () => {
      renderWithLayout(0.45)
      expect(
        screen.getByText(
          'Minimum height for this layout: 0.5 in. Shorter labels push {short_name} into {code}.'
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
