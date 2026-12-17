import { useId, useMemo, useState } from 'react'
import { CLASSIC_ID, type LabelGeometry, type LabelItem } from '../../types/labelLayout'
import type { LabelLayoutsApi } from '../../hooks/useLabelLayouts'
import { classicLayout } from '../../utils/layoutEngine/classic'
import { labelFields } from '../../utils/layoutEngine/fields'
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
const buttonClasses =
  'h-9 px-3 py-0 border border-mtg-border rounded text-sm text-mtg-text hover:bg-mtg-hover-bg transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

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
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const layout = api.selectedLayout ?? classicLayout(geometry)
  const values = useMemo(() => labelFields(sample, 'sets'), [sample])
  const icons = useMemo<LabelIcons>(
    () => (sampleIconUri ? { set_symbol: iconFromUri(sampleIconUri) } : {}),
    [sampleIconUri]
  )
  const scale = PREVIEW_WIDTH_PX / geometry.label_width

  const handleImport = async (file: File | undefined) => {
    if (!file) return
    const result = api.importLayout(await file.text())
    setImportError(result.ok ? null : `Can't import ${file.name}: ${result.error}`)
  }

  const handleExport = () => {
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
            setConfirmingDelete(false)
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
        <button type="button" onClick={handleExport} className={buttonClasses}>
          Export
        </button>
        {api.selectedLayout &&
          (confirmingDelete ? (
            <>
              <button
                type="button"
                onClick={() => {
                  api.deleteLayout(api.selectedId)
                  setConfirmingDelete(false)
                }}
                className={buttonClasses + ' text-red-500'}
              >
                Confirm delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className={buttonClasses}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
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
      <div className="mt-3 flex justify-center">
        <LabelRender
          layout={layout}
          width={geometry.label_width}
          height={geometry.label_height}
          values={values}
          icons={icons}
          scale={scale}
          className="bg-white border border-dashed border-gray-300"
        />
      </div>
      <p className="mt-2 text-xs text-mtg-text-muted">
        A sample label with this template. The PDF can differ slightly in letter spacing.
      </p>
    </SettingsCard>
  )
}
