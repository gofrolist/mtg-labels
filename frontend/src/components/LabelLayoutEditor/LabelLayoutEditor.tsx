import { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState } from 'react'
import type { GeneratePDFOptions } from '../../api/client'
import type { PrintJob } from '../../utils/printJob'
import { STORAGE_ERROR, type LabelLayoutsApi } from '../../hooks/useLabelLayouts'
import { useModalDialog } from '../../hooks/useModalDialog'
import type { TemplateMeasurementUnit } from '../../types'
import {
  CLASSIC_ID,
  type LabelGeometry,
  type LabelLayout,
  type LayoutSample,
} from '../../types/labelLayout'
import { downloadLayout, readLayoutFile } from '../../utils/layoutFile'
import { builtInLayout } from '../../utils/layoutEngine/builtIn'
import { fitLayout } from '../../utils/layoutEngine/fitLayout'
import {
  LAYOUT_BOUNDS,
  layoutNameError,
  parseLayoutJson,
  validateLayout,
} from '../../utils/layoutValidation'
import { ModalFrame } from '../Modal/ModalFrame'
import { EditorCanvas, type Zoom } from './EditorCanvas'
import { editorReducer, initEditorState, type EditorAction } from './editorState'
import { EditorToolbar } from './EditorToolbar'
import { newBlock, type PaletteFieldId } from './fieldCatalog'
import { FieldPalette, type InsertTarget } from './FieldPalette'
import { newBlockId, type Point } from './geometry'
import { PdfPreviewPanel, type PreviewScope, type PreviewViews } from './PdfPreviewPanel'
import { PropertiesPanel } from './PropertiesPanel'
import { SampleBar } from './SampleBar'
import { sampleLabel, sampleRequest, type SampleKind } from './samples'
import { useEditorShortcuts } from './useEditorShortcuts'
import { useFontsFailed } from './useFontsFailed'

/** The template the PDF preview prints a sample label on: what the PDF button sends. */
export type PdfTemplate = Pick<GeneratePDFOptions, 'template' | 'customTemplate'>

export interface LabelLayoutEditorProps {
  api: LabelLayoutsApi
  geometry: LabelGeometry
  /** At least one. */
  samples: LayoutSample[]
  pdfTemplate: PdfTemplate
  /** What the PDF button prints; with nothing selected, only the sample label is previewed. */
  printJob?: PrintJob
  unit: TemplateMeasurementUnit
  onClose: () => void
}

/** The layout being edited: CLASSIC_ID (the built-in one) or a saved layout's id, and its saved version. */
interface Source {
  id: string
  layout: LabelLayout
  /** How many of its blocks had no room on this template's label and were left out. */
  dropped: number
}

/** A question about dropping unsaved changes, and what runs if the user agrees. */
interface Pending {
  message: string
  run: () => void
}

/** `layout` as it would be saved (defaults filled in), or itself while it is invalid. */
function normalized(layout: LabelLayout): LabelLayout {
  const result = validateLayout(layout)
  return result.ok ? result.layout : layout
}

/** Two layouts are the same edit when everything but their ids is. */
function sameLayout(a: LabelLayout, b: LabelLayout): boolean {
  return JSON.stringify({ ...a, id: '' }) === JSON.stringify({ ...b, id: '' })
}

/** The label layout editor, as a full-screen dialog. Mount only while open. */
export function LabelLayoutEditor({
  api,
  geometry,
  samples,
  pdfTemplate,
  printJob,
  unit,
  onClose,
}: LabelLayoutEditorProps) {
  const titleId = useId()
  const builtIn = useMemo(() => builtInLayout(geometry), [geometry])
  const labelSize = { width: geometry.label_width, height: geometry.label_height }
  // A layout is edited on this template's label: one drawn on another size comes in where its
  // pins put it here, and is saved as drawn here.
  const sourceOf = (id: string, saved: LabelLayout): Source => {
    const layout = fitLayout(saved, geometry)
    return { id, layout, dropped: saved.blocks.length - layout.blocks.length }
  }
  const [source, setSource] = useState<Source>(() =>
    api.selectedLayout
      ? sourceOf(api.selectedLayout.id, api.selectedLayout)
      : sourceOf(CLASSIC_ID, builtIn)
  )
  const [state, dispatch] = useReducer(editorReducer, source.layout, initEditorState)
  const [sampleIndex, setSampleIndex] = useState(0)
  const [kind, setKind] = useState<SampleKind>('set')
  const [showHidden, setShowHidden] = useState(false)
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [pending, setPending] = useState<Pending | null>(null)
  // The success/error notice, and the draft it was shown for (null until the render
  // after it was raised): it goes away once the draft differs.
  const [notice, setNotice] = useState<{ text: string; draft: LabelLayout | null } | null>(null)
  // Built when the preview opens, so it doesn't change while it shows.
  const [previewViews, setPreviewViews] = useState<PreviewViews | null>(null)
  // Kept between previews: whoever is working on one label sees that label again.
  const [previewScope, setPreviewScope] = useState<PreviewScope>('selection')
  const insertRef = useRef<InsertTarget>(null)
  const layoutSelectRef = useRef<HTMLSelectElement>(null)
  // The control that raised the pending question: focus goes back to it when it closes.
  const pendingFromRef = useRef<HTMLElement | null>(null)
  // Set when the question closes: the control is disabled until that render commits.
  const restoreFocusRef = useRef(false)
  const fontsFailed = useFontsFailed()

  const { draft, selection } = state
  if (notice && notice.draft === null) setNotice({ ...notice, draft })
  const noticeText =
    notice && (notice.draft === null || notice.draft === draft) ? notice.text : null
  const showNotice = (text: string | null) =>
    setNotice(text === null ? null : { text, draft: null })
  const validation = useMemo(() => validateLayout(draft), [draft])
  const savedVersion = useMemo(() => normalized(source.layout), [source.layout])
  const dirty = !sameLayout(validation.ok ? validation.layout : draft, savedVersion)
  const sample = samples[Math.min(sampleIndex, samples.length - 1)]
  const label = useMemo(() => sampleLabel(sample, kind), [sample, kind])
  const request = sampleRequest(sample, kind)

  const saveBlocker =
    draft.blocks.length === 0
      ? "Add a field to the label first: an empty layout can't be saved"
      : validation.ok
        ? null
        : validation.error
  const selectionJob = printJob && printJob.labelCount > 0 ? printJob : null
  const previewBlocker =
    !request && !selectionJob
      ? 'Pick one of your sets as the sample to preview the PDF'
      : saveBlocker

  /** Run `action` now, or after the user agrees to drop unsaved changes. */
  const guard = (message: string, action: () => void) => {
    if (!dirty) return action()
    pendingFromRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    setPending({ message, run: action })
  }

  /** Close the pending question, putting focus back where it was raised. */
  const closePending = () => {
    setPending(null)
    restoreFocusRef.current = true
  }
  useEffect(() => {
    if (!restoreFocusRef.current || pending) return
    restoreFocusRef.current = false
    const from = pendingFromRef.current
    pendingFromRef.current = null
    if (from?.isConnected) from.focus()
    else layoutSelectRef.current?.focus()
  })

  // Escape steps back one thing at a time.
  const requestClose = () => {
    if (pending) return closePending()
    if (previewViews) return setPreviewViews(null)
    if (selection.length > 0) return dispatch({ type: 'select', ids: [] })
    guard('Close the editor and discard unsaved changes?', onClose)
  }
  // × and the backdrop close the editor (asking first with unsaved changes), whatever
  // is selected or showing; an open question is dropped and asked afresh.
  const closeEditor = () => {
    setPending(null)
    pendingFromRef.current = null
    guard('Close the editor and discard unsaved changes?', onClose)
  }
  const { dialogRef, initialFocusRef } = useModalDialog<HTMLButtonElement>(requestClose)
  const frozen = previewViews !== null || pending !== null

  // Duplicating at the block limit does nothing in the reducer: say why.
  const selectedCount = draft.blocks.filter(b => selection.includes(b.id)).length
  const overLimit =
    selectedCount > 0 && draft.blocks.length + selectedCount > LAYOUT_BOUNDS.blocks.max
  const send = useCallback(
    (action: EditorAction) => {
      if (action.type === 'duplicate' && overLimit) {
        setNotice({
          text: `A layout holds at most ${LAYOUT_BOUNDS.blocks.max} blocks.`,
          draft: null,
        })
      }
      dispatch(action)
    },
    [overLimit]
  )
  useEditorShortcuts(dialogRef, send, !frozen)

  // Leaving the page with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      // Older browsers only ask when this is set.
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const open = (id: string, saved: LabelLayout) => {
    const next = sourceOf(id, saved)
    setSource(next)
    dispatch({ type: 'load', layout: next.layout })
    setPreviewViews(null)
  }

  /** Select `id` for printing; the notice to show when that couldn't be stored. */
  const selectForPrinting = (id: string): string | null =>
    api.select(id) ? null : `Couldn't use it for printing: ${STORAGE_ERROR}`

  const pick = (id: string) =>
    guard('Open another layout and discard unsaved changes?', () => {
      const layout = id === CLASSIC_ID ? builtIn : api.layouts.find(l => l.id === id)
      if (!layout) return
      showNotice(selectForPrinting(id))
      open(id, layout)
    })

  const save = () => {
    if (!validation.ok || source.id === CLASSIC_ID) return
    const layout = { ...validation.layout, id: source.id }
    if (!api.saveLayout(layout)) return showNotice(`Can't save: ${STORAGE_ERROR}`)
    setSource({ id: layout.id, layout, dropped: 0 })
    showNotice(selectForPrinting(layout.id) ?? `Saved ${layout.name}.`)
  }

  const saveAs = (name: string) => {
    if (!validation.ok) return
    const layout = { ...validation.layout, id: crypto.randomUUID(), name }
    if (!api.saveLayout(layout)) return showNotice(`Can't save: ${STORAGE_ERROR}`)
    dispatch({ type: 'rename', name })
    setSource({ id: layout.id, layout, dropped: 0 })
    showNotice(selectForPrinting(layout.id) ?? `Saved ${name}.`)
  }

  const remove = () => {
    if (!api.deleteLayout(source.id)) return showNotice(`Can't delete: ${STORAGE_ERROR}`)
    // Deleting the layout in use already falls back to the built-in one; this covers the rest.
    showNotice(selectForPrinting(CLASSIC_ID))
    open(CLASSIC_ID, builtIn)
    // The Delete button goes away with the saved layout.
    layoutSelectRef.current?.focus()
  }

  const importFile = async (file: File) => {
    const read = await readLayoutFile(file)
    if (!read.ok) return showNotice(`Can't import ${file.name}: ${read.error}`)
    // Check it before asking to drop unsaved changes for it.
    const parsed = parseLayoutJson(read.text)
    if (!parsed.ok) return showNotice(`Can't import ${file.name}: ${parsed.error}`)
    guard('Import this layout and discard unsaved changes?', () => {
      // Importing also selects the layout for printing.
      const result = api.importLayout(read.text)
      if (!result.ok) return showNotice(`Can't import ${file.name}: ${result.error}`)
      showNotice(`Imported ${result.layout.name}.`)
      open(result.layout.id, result.layout)
    })
  }

  const addField = (
    field: PaletteFieldId,
    at: Point = { x: labelSize.width / 2, y: labelSize.height / 2 }
  ) => {
    if (draft.blocks.length >= LAYOUT_BOUNDS.blocks.max) {
      return showNotice(`A layout holds at most ${LAYOUT_BOUNDS.blocks.max} blocks.`)
    }
    const id = newBlockId(draft.blocks.map(b => b.id))
    dispatch({ type: 'add', block: newBlock(field, at, id, labelSize) })
  }

  const preview = () => {
    if (!validation.ok) return
    const labelLayout = validation.layout
    setPreviewViews({
      selection: selectionJob && {
        labelCount: selectionJob.labelCount,
        request: { ...selectionJob.request, labelLayout },
        problem: selectionJob.problem?.message ?? null,
      },
      sample: request && { ...request, ...pdfTemplate, placeholders: 0, labelLayout },
    })
  }

  return (
    <ModalFrame
      dialogRef={dialogRef}
      onClose={closeEditor}
      labelledBy={titleId}
      backdropClassName="bg-black/70"
      panelClassName="flex h-[94vh] w-[min(1400px,96vw)] flex-col overflow-hidden rounded-lg border border-mtg-border bg-mtg-card-bg shadow-xl"
    >
      <EditorToolbar
        titleId={titleId}
        closeRef={initialFocusRef}
        layoutSelectRef={layoutSelectRef}
        builtInName={builtIn.name}
        layouts={api.layouts}
        sourceId={source.id}
        onPick={pick}
        name={draft.name}
        onNameChange={name => dispatch({ type: 'layout', patch: { name }, mergeKey: 'name' })}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        dirty={dirty}
        saveBlocker={saveBlocker}
        onSave={save}
        onSaveAs={saveAs}
        onDelete={remove}
        onReset={() => dispatch({ type: 'replace', layout: source.layout })}
        onExport={() => validation.ok && downloadLayout(validation.layout)}
        onImport={file => void importFile(file)}
        previewBlocker={previewBlocker}
        onPreview={preview}
        onClose={closeEditor}
        frozen={frozen}
      />

      {pending && (
        <div
          role="alertdialog"
          aria-label="Unsaved changes"
          className="flex flex-wrap items-center gap-2 border-b border-mtg-border bg-mtg-bg px-3 py-2"
        >
          <span className="text-sm text-mtg-text">{pending.message}</span>
          <button
            type="button"
            className="btn btn-danger-solid"
            onClick={() => {
              const { run } = pending
              closePending()
              run()
            }}
          >
            Discard changes
          </button>
          {/* The safe answer has focus, as in the toolbar's delete confirmation. */}
          <button type="button" autoFocus className="btn" onClick={closePending}>
            Keep editing
          </button>
        </div>
      )}
      {/* Always mounted, so screen readers announce what is put into it. */}
      <p
        role="status"
        className={noticeText ? 'border-b border-mtg-border px-3 py-1.5 text-sm text-mtg-text' : ''}
      >
        {noticeText}
      </p>

      <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-1 gap-3 overflow-auto p-3 lg:auto-rows-auto lg:grid-cols-[200px_minmax(0,1fr)_300px] xl:grid-cols-[240px_minmax(0,1fr)_320px]">
        <div className="order-2 min-h-0 overflow-auto lg:order-1" inert={previewViews !== null}>
          <FieldPalette onAdd={field => addField(field)} insertRef={insertRef} />
        </div>
        <div className="order-1 flex min-h-[320px] flex-col gap-2 lg:order-2">
          {previewViews ? (
            <PdfPreviewPanel
              views={previewViews}
              scope={previewScope}
              onScopeChange={setPreviewScope}
              onClose={() => setPreviewViews(null)}
            />
          ) : (
            <>
              <SampleBar
                samples={samples}
                sampleIndex={sampleIndex}
                onSampleChange={setSampleIndex}
                kind={kind}
                onKindChange={setKind}
                showHidden={showHidden}
                onShowHiddenChange={setShowHidden}
                zoom={zoom}
                onZoomChange={setZoom}
              />
              {fontsFailed && (
                <p className="hint hint-warning">
                  Some fonts didn&apos;t load: the preview may differ from the PDF.
                </p>
              )}
              {source.dropped > 0 && (
                <p className="hint hint-warning">
                  {source.dropped === 1 ? '1 block has' : `${source.dropped} blocks have`} no room
                  on this label size and {source.dropped === 1 ? 'is' : 'are'} left out. Save would
                  remove {source.dropped === 1 ? 'it' : 'them'} from the layout; Save as… keeps the
                  original.
                </p>
              )}
              {/* A bad name is shown next to the name field instead; it is the blocker only when
                  the layout has blocks (an empty layout is reported first). */}
              {saveBlocker &&
                (draft.blocks.length === 0 || layoutNameError(draft.name) === null) && (
                  <p role="alert" className="hint hint-danger">
                    {draft.blocks.length === 0
                      ? 'Add a field to start: drag one from the left onto the label.'
                      : saveBlocker}
                  </p>
                )}
              <div className="min-h-[240px] flex-1">
                <EditorCanvas
                  layout={draft}
                  selection={selection}
                  dispatch={dispatch}
                  width={geometry.label_width}
                  height={geometry.label_height}
                  sample={label}
                  zoom={zoom}
                  showHidden={showHidden}
                  onDropField={addField}
                />
              </div>
              <p className="hint">
                Drag to move, drag the handles to resize; hold Alt to stop snapping. Shift-click or
                drag a box to select several. Arrows nudge (Shift: more), Delete removes, Ctrl/Cmd+D
                duplicates, Ctrl/Cmd+Z undoes.
              </p>
            </>
          )}
        </div>
        <div className="order-3 min-h-0 overflow-auto" inert={previewViews !== null}>
          <PropertiesPanel
            layout={draft}
            selection={selection}
            dispatch={send}
            unit={unit}
            labelWidth={geometry.label_width}
            labelHeight={geometry.label_height}
            insertRef={insertRef}
          />
        </div>
      </div>
    </ModalFrame>
  )
}
