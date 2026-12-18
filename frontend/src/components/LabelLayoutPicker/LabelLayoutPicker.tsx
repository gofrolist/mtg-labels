import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react'
import { CLASSIC_ID, type LabelGeometry, type LayoutSample } from '../../types/labelLayout'
import { STORAGE_ERROR, type LabelLayoutsApi } from '../../hooks/useLabelLayouts'
import { classicLayout } from '../../utils/layoutEngine/classic'
import { downloadLayout, readLayoutFile } from '../../utils/layoutFile'
import { sampleLabel } from '../LabelLayoutEditor/samples'
import { LabelRender } from '../LabelRender/LabelRender'
import { SettingsCard } from '../TemplateCustomizer/SettingsCard'
import { inputClasses } from '../TemplateCustomizer/NumField'
import type { TemplateMeasurementUnit } from '../../types'
import type { PdfTemplate } from '../LabelLayoutEditor/LabelLayoutEditor'

// The editor (and its drag libraries) loads only when it is opened.
const LabelLayoutEditor = lazy(() =>
  import('../LabelLayoutEditor/LabelLayoutEditor').then(m => ({ default: m.LabelLayoutEditor }))
)

/** The label previewed when the app has no sets yet: a long name shows the fitting rules. */
// eslint-disable-next-line react-refresh/only-export-components -- a constant tied to this picker
export const DEFAULT_LAYOUT_SAMPLE: LayoutSample = {
  item: {
    name: 'Duskmourn: House of Horror',
    code: 'dsk',
    released_at: '2024-09-27',
    set_type: 'expansion',
  },
}

/** What every label is scaled to fit: as tall as the two rows of controls beside it. A wide
 * label also shrinks to its column. */
const PREVIEW_WIDTH_PX = 320
const PREVIEW_HEIGHT_PX = 84
const buttonClasses =
  'h-9 py-0 text-sm border border-mtg-border rounded text-mtg-text hover:bg-mtg-hover-bg transition-colors disabled:opacity-50 disabled:cursor-not-allowed has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-mtg-accent'

interface LabelLayoutPickerProps {
  api: LabelLayoutsApi
  geometry: LabelGeometry
  /** Sets to preview; the first is shown, or DEFAULT_LAYOUT_SAMPLE when there are none. */
  samples: LayoutSample[]
  /** The template the editor's PDF preview prints on. */
  pdfTemplate: PdfTemplate
  /** The unit the editor shows positions in. */
  unit: TemplateMeasurementUnit
}

/**
 * Pick the layout labels print with (Classic or a saved one), open it in the editor,
 * import and export layouts as JSON, and preview a sample label with the current template.
 */
export function LabelLayoutPicker({
  api,
  geometry,
  samples,
  pdfTemplate,
  unit,
}: LabelLayoutPickerProps) {
  const selectId = useId()
  const [editing, setEditing] = useState(false)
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
  const sample = samples[0] ?? DEFAULT_LAYOUT_SAMPLE
  const { values, icons } = useMemo(() => sampleLabel(sample, 'set'), [sample])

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
      <div className="@container">
        <div className="grid gap-3 @min-[416px]:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex gap-2">
              <select
                id={selectId}
                ref={selectRef}
                aria-label="Label layout"
                value={api.selectedId}
                onChange={e => {
                  setConfirmingDeleteId(null)
                  setFocusAfter(null)
                  setError(
                    api.select(e.target.value) ? null : `Can't switch layout: ${STORAGE_ERROR}`
                  )
                }}
                className={inputClasses + ' flex-1 min-w-0'}
              >
                <option value={CLASSIC_ID}>Classic</option>
                {api.layouts.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              {api.selectedLayout && !confirmId && (
                <button
                  ref={deleteRef}
                  type="button"
                  onClick={() => {
                    setFocusAfter(null)
                    setConfirmingDeleteId(api.selectedId)
                  }}
                  className={buttonClasses + ' shrink-0 px-3'}
                >
                  Delete
                </button>
              )}
            </div>
            <div className="flex gap-1.5">
              {confirmId ? (
                <>
                  <button
                    ref={confirmRef}
                    type="button"
                    onClick={() =>
                      api.selectedLayout && handleDelete(confirmId, api.selectedLayout.name)
                    }
                    className={buttonClasses + ' flex-auto px-2 text-red-500'}
                  >
                    Confirm delete
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingDeleteId(null)
                      setFocusAfter('delete')
                    }}
                    className={buttonClasses + ' flex-auto px-2'}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <label
                    className={
                      buttonClasses +
                      ' flex flex-auto px-2 items-center justify-center cursor-pointer'
                    }
                  >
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
                    className={buttonClasses + ' flex-auto px-2'}
                  >
                    Export
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingDeleteId(null)
                      setEditing(true)
                    }}
                    disabled={!validGeometry}
                    className={buttonClasses + ' flex-auto px-2'}
                  >
                    Edit…
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="min-w-0" style={{ height: PREVIEW_HEIGHT_PX }}>
            {layout && validGeometry ? (
              <div title="A sample label with this template. The PDF can differ slightly in letter spacing.">
                <LabelRender
                  layout={layout}
                  width={label_width}
                  margins={[label_margin_x, label_margin_y]}
                  height={label_height}
                  values={values}
                  icons={icons}
                  scale={Math.min(PREVIEW_WIDTH_PX / label_width, PREVIEW_HEIGHT_PX / label_height)}
                  className="h-auto max-w-full bg-white border border-dashed border-gray-300"
                />
              </div>
            ) : (
              <p className="text-xs text-mtg-text-muted">Fix the label size to see a preview.</p>
            )}
          </div>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-500">
          {error}
        </p>
      )}
      <Suspense fallback={null}>
        {editing && (
          <LabelLayoutEditor
            api={api}
            geometry={geometry}
            samples={samples.length > 0 ? samples : [DEFAULT_LAYOUT_SAMPLE]}
            pdfTemplate={pdfTemplate}
            unit={unit}
            onClose={() => setEditing(false)}
          />
        )}
      </Suspense>
    </SettingsCard>
  )
}
