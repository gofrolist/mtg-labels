import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { CLASSIC_ID, type LabelGeometry, type LabelItem } from '../../types/labelLayout'
import type { LabelLayoutsApi } from '../../hooks/useLabelLayouts'
import { classicLayout } from '../../utils/layoutEngine/classic'
import { labelFields } from '../../utils/layoutEngine/fields'
import { MAX_LAYOUT_JSON_LENGTH } from '../../utils/layoutValidation'
import { iconFromUri, type LabelIcons } from '../../utils/labelIcons'
import { LabelRender } from '../LabelRender/LabelRender'
import { SettingsCard } from '../TemplateCustomizer/SettingsCard'
import { inputClasses } from '../TemplateCustomizer/NumField'

/** The label previewed when no set is selected: a long name shows the fitting rules. */
// eslint-disable-next-line react-refresh/only-export-components -- a constant tied to this picker
export const DEFAULT_LAYOUT_SAMPLE: LabelItem = {
  name: 'Duskmourn: House of Horror',
  code: 'dsk',
  released_at: '2024-09-27',
  set_type: 'expansion',
}

const PREVIEW_WIDTH_PX = 280
// The largest file read: a valid layout is at most 64,000 characters, up to 4 bytes each in UTF-8.
const MAX_IMPORT_BYTES = 4 * MAX_LAYOUT_JSON_LENGTH
const buttonClasses =
  'h-9 px-3 py-0 border border-mtg-border rounded text-sm text-mtg-text hover:bg-mtg-hover-bg transition-colors disabled:opacity-50 disabled:cursor-not-allowed has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-mtg-accent'

interface LabelLayoutPickerProps {
  api: LabelLayoutsApi
  geometry: LabelGeometry
  sample: LabelItem
  sampleIconUri?: string
}

/**
 * Pick the layout labels print with (Classic or a saved one), import and export
 * layouts as JSON, and preview a sample label with the current template.
 */
export function LabelLayoutPicker({
  api,
  geometry,
  sample,
  sampleIconUri,
}: LabelLayoutPickerProps) {
  const selectId = useId()
  const [importError, setImportError] = useState<string | null>(null)
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  const { label_width, label_height, label_margin_x, label_margin_y } = geometry
  const validGeometry =
    Number.isFinite(label_width) &&
    Number.isFinite(label_height) &&
    label_width > 0 &&
    label_height > 0
  const classic = useMemo(
    () =>
      validGeometry
        ? classicLayout({ label_width, label_height, label_margin_x, label_margin_y })
        : null,
    [validGeometry, label_width, label_height, label_margin_x, label_margin_y]
  )
  const layout = api.selectedLayout ?? classic
  // Only the layout the confirmation was asked for; a changed selection cancels it.
  const confirmId = confirmingDeleteId === api.selectedId ? confirmingDeleteId : null
  useEffect(() => {
    if (confirmId) confirmRef.current?.focus()
  }, [confirmId])
  const values = useMemo(() => labelFields(sample, 'sets'), [sample])
  const icons = useMemo<LabelIcons>(
    () => (sampleIconUri ? { set_symbol: iconFromUri(sampleIconUri) } : {}),
    [sampleIconUri]
  )

  const handleImport = async (file: File | undefined) => {
    if (!file) return
    const refuse = (reason: string) => setImportError(`Can't import ${file.name}: ${reason}`)
    if (file.size > MAX_IMPORT_BYTES) return refuse('Layout is too large')
    let raw: string
    try {
      raw = await file.text()
    } catch {
      return refuse('the file could not be read')
    }
    const result = api.importLayout(raw)
    if (result.ok) setImportError(null)
    else refuse(result.error)
  }

  const handleExport = () => {
    if (!layout) return
    const blob = new Blob([JSON.stringify(layout, null, 2) + '\n'], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${layout.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'layout'}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <SettingsCard
      title="Label Layout"
      icon={
        <>
          <rect x="3" y="6" width="18" height="12" rx="2" />
          <path d="M7 10h6M7 14h4" />
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={selectId}
          aria-label="Label layout"
          value={api.selectedId}
          onChange={e => {
            setConfirmingDeleteId(null)
            api.select(e.target.value)
          }}
          className={inputClasses + ' flex-1 min-w-[160px]'}
        >
          <option value={CLASSIC_ID}>Classic</option>
          {api.layouts.map(l => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <label className={buttonClasses + ' flex items-center cursor-pointer'}>
          Import…
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Import layout file"
            className="sr-only"
            onChange={e => {
              void handleImport(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        <button type="button" onClick={handleExport} disabled={!layout} className={buttonClasses}>
          Export
        </button>
        {api.selectedLayout &&
          (confirmId ? (
            <>
              <button
                ref={confirmRef}
                type="button"
                onClick={() => {
                  api.deleteLayout(confirmId)
                  setConfirmingDeleteId(null)
                }}
                className={buttonClasses + ' text-red-500'}
              >
                Confirm delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDeleteId(null)}
                className={buttonClasses}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDeleteId(api.selectedId)}
              className={buttonClasses}
            >
              Delete
            </button>
          ))}
      </div>
      {importError && (
        <p role="alert" className="mt-2 text-xs text-red-500">
          {importError}
        </p>
      )}
      {layout && validGeometry ? (
        <>
          <div className="mt-3 flex justify-center">
            <LabelRender
              layout={layout}
              width={label_width}
              height={label_height}
              values={values}
              icons={icons}
              scale={PREVIEW_WIDTH_PX / label_width}
              className="bg-white border border-dashed border-gray-300"
            />
          </div>
          <p className="mt-2 text-xs text-mtg-text-muted">
            A sample label with this template. The PDF can differ slightly in letter spacing.
          </p>
        </>
      ) : (
        <p className="mt-3 text-xs text-mtg-text-muted">Fix the label size to see a preview.</p>
      )}
    </SettingsCard>
  )
}
