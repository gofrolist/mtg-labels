import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { CLASSIC_ID, type LabelGeometry, type LabelItem } from '../../types/labelLayout'
import { STORAGE_ERROR, type LabelLayoutsApi } from '../../hooks/useLabelLayouts'
import { classicLayout } from '../../utils/layoutEngine/classic'
import { labelFields } from '../../utils/layoutEngine/fields'
import { downloadLayout, readLayoutFile } from '../../utils/layoutFile'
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
  const [error, setError] = useState<string | null>(null)
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const selectRef = useRef<HTMLSelectElement>(null)
  // Where focus goes after the confirmation closes (its buttons disappear).
  const [focusAfter, setFocusAfter] = useState<'delete' | 'select' | null>(null)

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
  // A selection changed elsewhere (another tab, the editor) cancels the confirmation:
  // it must not come back when that layout is selected again.
  if (confirmingDeleteId !== null && confirmingDeleteId !== api.selectedId) {
    setConfirmingDeleteId(null)
  }
  const confirmId = confirmingDeleteId === api.selectedId ? confirmingDeleteId : null
  useEffect(() => {
    if (confirmId) confirmRef.current?.focus()
  }, [confirmId])
  useEffect(() => {
    if (focusAfter === 'delete') deleteRef.current?.focus()
    if (focusAfter === 'select') selectRef.current?.focus()
  }, [focusAfter])
  const values = useMemo(() => labelFields(sample, 'sets'), [sample])
  const icons = useMemo<LabelIcons>(
    () => (sampleIconUri ? { set_symbol: iconFromUri(sampleIconUri) } : {}),
    [sampleIconUri]
  )

  const handleImport = async (file: File | undefined) => {
    if (!file) return
    const read = await readLayoutFile(file)
    const result = read.ok ? api.importLayout(read.text) : read
    setError(result.ok ? null : `Can't import ${file.name}: ${result.error}`)
  }

  const handleDelete = (id: string, name: string) => {
    setConfirmingDeleteId(null)
    if (api.deleteLayout(id)) {
      setError(null)
      setFocusAfter('select')
    } else {
      setError(`Can't delete ${name}: ${STORAGE_ERROR}`)
      setFocusAfter('delete')
    }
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
          ref={selectRef}
          aria-label="Label layout"
          value={api.selectedId}
          onChange={e => {
            setConfirmingDeleteId(null)
            setFocusAfter(null)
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
        <button
          type="button"
          onClick={() => layout && downloadLayout(layout)}
          disabled={!layout}
          className={buttonClasses}
        >
          Export
        </button>
        {api.selectedLayout &&
          (confirmId ? (
            <>
              <button
                ref={confirmRef}
                type="button"
                onClick={() =>
                  api.selectedLayout && handleDelete(confirmId, api.selectedLayout.name)
                }
                className={buttonClasses + ' text-red-500'}
              >
                Confirm delete
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmingDeleteId(null)
                  setFocusAfter('delete')
                }}
                className={buttonClasses}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              ref={deleteRef}
              type="button"
              onClick={() => {
                setFocusAfter(null)
                setConfirmingDeleteId(api.selectedId)
              }}
              className={buttonClasses}
            >
              Delete
            </button>
          ))}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-500">
          {error}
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
