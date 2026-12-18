import { useState, useRef, useEffect, useId, useMemo } from 'react'
import type { CustomTemplateDimensions, TemplateMeasurementUnit } from '../../types'
import { LABEL_TEMPLATES, PAGE_SIZES, presetTemplate } from '../../constants/templates'
import type { CustomTemplatesApi } from '../../hooks/useCustomTemplates'
import { useTemplateEditor } from '../../hooks/useTemplateEditor'
import type { LayoutSample } from '../../types/labelLayout'
import type { LabelLayoutsApi } from '../../hooks/useLabelLayouts'
import { LabelLayoutPicker } from '../LabelLayoutPicker/LabelLayoutPicker'
import { labelGeometry, pageSizeKey } from '../../utils/templateUtils'
import { customTemplateToBackendFormat, toPoints } from '../../utils/unitConversion'
import { classicLayout } from '../../utils/layoutEngine/classic'
import {
  heightProblems,
  layoutMinHeight,
  tailedLetters,
  type HeightProblem,
} from '../../utils/layoutEngine/minHeight'
import { customTemplateError, minLabelHeight } from '../../utils/templateValidation'
import { PagePreview } from './PagePreview'
import { FullPreviewDialog } from './FullPreviewDialog'
import { PlaceholdersInput } from './PlaceholdersInput'
import { NumField, inputClasses } from './NumField'
import { NumberInput } from '../NumberInput/NumberInput'
import { SettingsCard } from './SettingsCard'
import { ToggleSwitch } from './ToggleSwitch'
import { StrokeIcon } from '../icons'

interface TemplateCustomizerProps {
  isOpen: boolean
  customTemplate: CustomTemplateDimensions | null
  useCustomTemplate: boolean
  useCustomQuantity: boolean
  cropMarks: boolean
  templateId: string | null
  placeholders: number
  customTemplatesApi: CustomTemplatesApi
  onCustomTemplateChange: (template: CustomTemplateDimensions | null) => void
  onUseCustomTemplateChange: (value: boolean) => void
  onUseCustomQuantityChange: (value: boolean) => void
  onCropMarksChange: (value: boolean) => void
  onPlaceholdersChange: (value: number) => void
  onTemplateChange: (templateId: string | null) => void
  /** Saved label layouts; the Label Layout card shows only when given. */
  labelLayoutsApi?: LabelLayoutsApi
  /** Sets the layout preview and editor can show (the first is previewed). */
  layoutSamples?: LayoutSample[]
}

/** "{a} past the label's edge" / "{a} into {b}", for the hint below the label height. */
function describeProblems(problems: HeightProblem[]): string {
  const said = new Set<string>()
  for (const { blocks } of problems) {
    said.add(
      blocks.length === 1
        ? `${blocks[0].text} past the label's edge`
        : `${blocks[0].text} into ${blocks[1].text}`
    )
  }
  return [...said].join(', ')
}

/** A label height (points) Classic has room for all its rows on, whatever the template. */
const CLASSIC_FULL_HEIGHT_PT = 100

export function TemplateCustomizer({
  isOpen,
  customTemplate,
  useCustomTemplate,
  useCustomQuantity,
  cropMarks,
  templateId,
  placeholders,
  customTemplatesApi,
  onCustomTemplateChange,
  onUseCustomTemplateChange,
  onUseCustomQuantityChange,
  onCropMarksChange,
  onPlaceholdersChange,
  onTemplateChange,
  labelLayoutsApi,
  layoutSamples,
}: TemplateCustomizerProps) {
  const loadTemplateId = useId()
  const unitId = useId()
  const quickSizeId = useId()
  const [showFullPreview, setShowFullPreview] = useState(false)
  const [previewContainerSize, setPreviewContainerSize] = useState<{
    width: number
    height: number
  } | null>(null)
  const previewContainerRef = useRef<HTMLDivElement>(null)
  const {
    template,
    savedTemplates,
    setConfirmingDeleteId,
    setConfirmOverwrite,
    saveName,
    setSaveName,
    confirmingDeleteId,
    confirmOverwrite,
    selectedSavedId,
    handleToggle,
    update,
    handleUnitChange,
    handlePageSize,
    handleSave,
    handleConfirmOverwrite,
    handleTemplateSelect,
    handleDeleteSaved,
  } = useTemplateEditor({
    customTemplate,
    templateId,
    customTemplatesApi,
    onCustomTemplateChange,
    onUseCustomTemplateChange,
    onTemplateChange,
  })

  useEffect(() => {
    const el = previewContainerRef.current
    if (!el) return
    const ro = new ResizeObserver(entries => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect
        if (width > 0 && height > 0) {
          setPreviewContainerSize({ width, height })
        }
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [isOpen])

  // What the PDF prints: the same inputs as PDFGenerator, not the editor's working copy.
  const { label_width, label_height, label_margin_x, label_margin_y } = labelGeometry(
    templateId,
    useCustomTemplate,
    customTemplate
  )
  const geometry = useMemo(
    () => ({ label_width, label_height, label_margin_x, label_margin_y }),
    [label_width, label_height, label_margin_x, label_margin_y]
  )
  // What the editor's PDF preview prints on: the same template PDFGenerator sends.
  const pdfTemplate = useMemo(
    () => ({
      template: presetTemplate(templateId).id,
      customTemplate:
        useCustomTemplate && customTemplate
          ? customTemplateToBackendFormat(customTemplate)
          : undefined,
    }),
    [templateId, useCustomTemplate, customTemplate]
  )
  const totalLabels = template.columns * template.rows
  const templateError = useCustomTemplate ? customTemplateError(template) : null
  // The shortest label the selected layout's text prints whole on. Classic is built for each
  // template and leaves out what a short label has no room for, so it is measured as built for
  // one with room for all of it: its rows hang from the top at any height.
  const savedLayout = labelLayoutsApi?.selectedLayout ?? null
  const layout = useMemo(
    () => savedLayout ?? classicLayout({ ...geometry, label_height: CLASSIC_FULL_HEIGHT_PT }),
    [savedLayout, geometry]
  )
  const margins = useMemo(
    () => [geometry.label_margin_x, geometry.label_margin_y] as const,
    [geometry]
  )
  const labelWidthPt = toPoints(template.labelWidth, template.unit)
  const minHeightPt = useMemo(
    () => layoutMinHeight(layout, labelWidthPt, margins),
    [layout, labelWidthPt, margins]
  )
  const minHeight = minLabelHeight(template.unit, minHeightPt)
  const tailed = useMemo(
    () => tailedLetters(layout, labelWidthPt, margins),
    [layout, labelWidthPt, margins]
  )
  const problems = useMemo(
    () =>
      heightProblems(layout, labelWidthPt, toPoints(template.labelHeight, template.unit), margins),
    [layout, labelWidthPt, margins, template.labelHeight, template.unit]
  )
  const tooShort = problems.length > 0

  return (
    <div
      className="overflow-hidden grid transition-[grid-template-rows] duration-200 ease-out bg-mtg-card-bg border-b border-mtg-border"
      style={{ gridTemplateRows: isOpen ? '1fr' : '0fr' }}
      // The collapsed panel stays in the DOM (0fr) so it can animate open;
      // inert keeps its controls out of the tab order and accessibility tree.
      inert={!isOpen}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="container mx-auto px-4 py-4">
          {/* Toggle switches */}
          <div className="flex flex-col gap-3 mb-6">
            <ToggleSwitch checked={useCustomTemplate} onChange={handleToggle}>
              Use Custom Template
            </ToggleSwitch>
            <ToggleSwitch checked={useCustomQuantity} onChange={onUseCustomQuantityChange}>
              Use Custom Quantity
              <span
                className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-mtg-text-muted/20 text-mtg-text-muted text-xs cursor-help"
                title="Set how many labels to print for each selected item. The quantity input appears next to selected items when enabled."
              >
                ?
              </span>
            </ToggleSwitch>
            <ToggleSwitch checked={cropMarks} onChange={onCropMarksChange}>
              Print Crop Marks
              <span
                className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-mtg-text-muted/20 text-mtg-text-muted text-xs cursor-help"
                title="For plain sticker paper you cut yourself: prints guide lines in the page margins, in line with every label edge, and a small + on every label corner."
              >
                ?
              </span>
            </ToggleSwitch>
          </div>

          {/* Load template */}
          <div className="flex flex-wrap items-end gap-4 mb-6">
            <div className="min-w-[200px] flex-1">
              <label htmlFor={loadTemplateId} className="block text-sm text-mtg-text mb-2">
                Load template
              </label>
              <div className="flex gap-2">
                <select
                  id={loadTemplateId}
                  value={templateId ?? ''}
                  onChange={e => handleTemplateSelect(e.target.value)}
                  className={inputClasses + ' flex-1'}
                >
                  <option value="" disabled>
                    Select a template…
                  </option>
                  <optgroup label="Presets">
                    {Object.values(LABEL_TEMPLATES).map(t => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </optgroup>
                  {savedTemplates.length > 0 && (
                    <optgroup label="Saved">
                      {savedTemplates.map(t => (
                        <option key={t.id} value={'saved:' + t.id}>
                          {t.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {selectedSavedId &&
                  (confirmingDeleteId === selectedSavedId ? (
                    <div className="flex gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDeleteSaved(selectedSavedId)}
                        className="h-9 flex items-center px-3 py-0 bg-red-600 text-white text-sm rounded hover:bg-red-700 transition-colors"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDeleteId(null)}
                        className="h-9 flex items-center px-3 py-0 text-sm border border-mtg-border rounded hover:bg-mtg-hover-bg transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDeleteSaved(selectedSavedId)}
                      className="h-9 flex items-center px-3 py-0 text-red-600 text-sm hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 rounded border border-red-300 dark:border-red-800 shrink-0"
                      title="Delete this template"
                      aria-label="Delete selected template"
                    >
                      Delete
                    </button>
                  ))}
              </div>
            </div>
            <div className="flex items-end gap-2 min-w-[200px] flex-1">
              <div className="flex-1 min-w-[120px]">
                <label className="block text-sm text-mtg-text mb-2">Save as</label>
                <div className="flex h-9">
                  <input
                    type="text"
                    placeholder="Template name…"
                    autoComplete="off"
                    value={saveName}
                    onChange={e => setSaveName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSave()}
                    aria-label="Save template as"
                    className={inputClasses + ' !h-full'}
                  />
                </div>
              </div>
              <button
                onClick={handleSave}
                disabled={!saveName.trim() || !useCustomTemplate}
                className="h-9 flex items-center justify-center px-3 py-0 bg-mtg-accent text-gray-900 font-medium rounded text-sm hover:bg-mtg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
              >
                Save
              </button>
            </div>
            {confirmOverwrite && (
              <div className="flex items-center gap-2 w-full mt-2 px-3 py-2 bg-mtg-section-bg border border-mtg-border rounded-lg text-sm">
                <span className="text-mtg-text">
                  Overwrite &ldquo;{confirmOverwrite.name}&rdquo;?
                </span>
                <button
                  type="button"
                  onClick={handleConfirmOverwrite}
                  className="h-7 px-2 py-0 bg-mtg-accent text-gray-900 font-medium rounded text-xs hover:bg-mtg-accent-hover transition-colors"
                >
                  Overwrite
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmOverwrite(null)}
                  className="h-7 px-2 py-0 border border-mtg-border rounded text-xs hover:bg-mtg-hover-bg transition-colors"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {labelLayoutsApi && (
            <div className="mb-6">
              <LabelLayoutPicker
                api={labelLayoutsApi}
                geometry={geometry}
                samples={layoutSamples ?? []}
                pdfTemplate={pdfTemplate}
                unit={template.unit}
              />
            </div>
          )}

          {/* Grid: controls + preview */}
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-6">
            {/* Controls - 2x2 grid on desktop, stacked on mobile */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <SettingsCard
                title="Page Size"
                icon={
                  <>
                    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                    <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                  </>
                }
              >
                <div className="flex items-end gap-2 mb-3">
                  <div className="flex-1">
                    <label className="text-xs text-mtg-text-muted block mb-1">Width</label>
                    <NumberInput
                      value={template.pageWidth}
                      min={1}
                      step={0.01}
                      onValueChange={v => update({ pageWidth: v })}
                      aria-label="Page width"
                      className={inputClasses}
                    />
                  </div>
                  <div className="flex-1">
                    <label className="text-xs text-mtg-text-muted block mb-1">Height</label>
                    <NumberInput
                      value={template.pageHeight}
                      min={1}
                      step={0.01}
                      onValueChange={v => update({ pageHeight: v })}
                      aria-label="Page height"
                      className={inputClasses}
                    />
                  </div>
                  <div className="w-16">
                    <label htmlFor={unitId} className="text-xs text-mtg-text-muted block mb-1">
                      Unit
                    </label>
                    <select
                      id={unitId}
                      value={template.unit}
                      onChange={e => handleUnitChange(e.target.value as TemplateMeasurementUnit)}
                      className="w-full h-9 px-2 py-1.5 border border-mtg-border rounded-lg bg-mtg-input-bg text-mtg-text text-sm"
                    >
                      <option value="in">in</option>
                      <option value="mm">mm</option>
                      <option value="cm">cm</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor={quickSizeId} className="text-xs text-mtg-text-muted block mb-1">
                    Quick Size
                  </label>
                  <select
                    id={quickSizeId}
                    value={
                      pageSizeKey(
                        template.pageWidth,
                        template.pageHeight,
                        template.unit,
                        template.unit === 'mm' ? 2 : 0.1
                      ) ?? ''
                    }
                    onChange={e => handlePageSize(e.target.value)}
                    className={inputClasses}
                  >
                    <option value="">Custom</option>
                    {Object.entries(PAGE_SIZES).map(([key, size]) => (
                      <option key={key} value={key}>
                        {size.label}
                      </option>
                    ))}
                  </select>
                </div>
              </SettingsCard>

              <SettingsCard
                title="Page Margins"
                icon={
                  <>
                    <path d="M3 3v18h18" />
                    <path d="M7 12h10" />
                    <path d="M12 7v10" />
                  </>
                }
              >
                <div className="grid grid-cols-2 gap-3">
                  <NumField
                    label="Top"
                    value={template.marginTop}
                    onChange={v => update({ marginTop: v })}
                  />
                  <NumField
                    label="Left"
                    value={template.marginLeft}
                    onChange={v => update({ marginLeft: v })}
                  />
                </div>
              </SettingsCard>

              <SettingsCard
                title="Grid Layout"
                icon={
                  <>
                    <rect width="18" height="18" x="3" y="3" rx="2" />
                    <path d="M3 9h18" />
                    <path d="M3 15h18" />
                    <path d="M9 3v18" />
                    <path d="M15 3v18" />
                  </>
                }
              >
                <div className="grid grid-cols-2 gap-3">
                  <NumField
                    label="Columns"
                    value={template.columns}
                    onChange={v => update({ columns: v })}
                    min={1}
                    step={1}
                    integer
                  />
                  <NumField
                    label="Rows"
                    value={template.rows}
                    onChange={v => update({ rows: v })}
                    min={1}
                    step={1}
                    integer
                  />
                  <NumField
                    label="H Gap"
                    value={template.horizontalGap}
                    onChange={v => update({ horizontalGap: v })}
                  />
                  <NumField
                    label="V Gap"
                    value={template.verticalGap}
                    onChange={v => update({ verticalGap: v })}
                  />
                </div>
              </SettingsCard>

              <SettingsCard
                title="Label Size"
                icon={
                  <>
                    <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
                    <circle cx="7.5" cy="7.5" r=".5" fill="currentColor" />
                  </>
                }
              >
                <div className="grid grid-cols-2 gap-3">
                  <NumField
                    label="Width"
                    value={template.labelWidth}
                    onChange={v => update({ labelWidth: v })}
                    min={0.1}
                  />
                  <NumField
                    label="Height"
                    value={template.labelHeight}
                    onChange={v => update({ labelHeight: v })}
                    min={0.1}
                  />
                </div>
                <p
                  role="status"
                  className={`mt-2 text-xs ${tooShort ? 'text-amber-600 dark:text-amber-400' : 'text-mtg-text-muted'}`}
                >
                  {minHeightPt > 0 && (
                    <>
                      Minimum height for this layout: {minHeight} {template.unit}
                      {tailed &&
                        ` (${minLabelHeight(template.unit, tailed.minHeight)} ${template.unit} if you print the divider letter ${tailed.letters.join(' or ')})`}
                      {tooShort &&
                        (savedLayout
                          ? `. Shorter labels push ${describeProblems(problems)}.`
                          : ". Shorter labels push the set code and date past the label's edge.")}
                    </>
                  )}
                </p>
              </SettingsCard>
            </div>

            {/* Preview */}
            <div className="rounded-lg border border-mtg-border bg-mtg-section-bg overflow-hidden flex flex-col min-h-0">
              <div className="flex items-center justify-between p-4 border-b border-mtg-border">
                <h3 className="font-semibold text-mtg-text flex items-center gap-2">
                  <StrokeIcon className="text-mtg-accent shrink-0">
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </StrokeIcon>{' '}
                  Page Preview
                </h3>
                <button
                  type="button"
                  onClick={() => setShowFullPreview(true)}
                  className="hidden lg:flex h-9 items-center px-3 py-0 text-sm font-medium bg-mtg-accent text-gray-900 rounded hover:bg-mtg-accent-hover transition-colors"
                >
                  Fullscreen
                </button>
              </div>
              <div
                ref={previewContainerRef}
                className="flex-1 flex items-center justify-center p-4 bg-mtg-section-header-bg min-h-0"
              >
                <PagePreview
                  template={template}
                  containerSize={previewContainerSize ?? undefined}
                  placeholders={placeholders}
                />
              </div>
              <div className="flex items-center justify-between px-4 py-2 border-t border-mtg-border">
                <PlaceholdersInput
                  templateId={templateId}
                  placeholders={placeholders}
                  onPlaceholdersChange={onPlaceholdersChange}
                  customTemplate={customTemplate}
                  useCustomTemplate={useCustomTemplate}
                />
                {templateError ? (
                  <p role="status" className="text-xs text-red-500">
                    {templateError}
                  </p>
                ) : null}
                <p className="text-xs text-mtg-text-muted">
                  {totalLabels} labels ({template.columns}&times;{template.rows}) •{' '}
                  {template.pageWidth}&times;{template.pageHeight} {template.unit}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showFullPreview && (
        <FullPreviewDialog
          template={template}
          placeholders={placeholders}
          totalLabels={totalLabels}
          onClose={() => setShowFullPreview(false)}
        />
      )}
    </div>
  )
}
