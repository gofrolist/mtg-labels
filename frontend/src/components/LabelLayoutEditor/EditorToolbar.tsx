import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
  type RefObject,
} from 'react'
import { CLASSIC_ID, type LabelLayout } from '../../types/labelLayout'
import { layoutNameError } from '../../utils/layoutValidation'
import { fieldClasses } from '../TemplateCustomizer/NumField'
import { CloseIconButton } from '../Modal/ModalFrame'
import { editorButtonClass } from './controls'

interface EditorToolbarProps {
  titleId: string
  closeRef: RefObject<HTMLButtonElement | null>
  /** The Layout select, for the editor to move focus to (after a delete, say). */
  layoutSelectRef?: Ref<HTMLSelectElement>
  layouts: LabelLayout[]
  sourceId: string
  onPick: (id: string) => void
  name: string
  onNameChange: (name: string) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  dirty: boolean
  saveBlocker: string | null
  onSave: () => void
  onSaveAs: (name: string) => void
  onDelete: () => void
  onReset: () => void
  onExport: () => void
  onImport: (file: File) => void
  previewBlocker: string | null
  onPreview: () => void
  onClose: () => void
  /** The draft can't change now (a preview or a question is showing): its controls are off. */
  frozen?: boolean
}

export function EditorToolbar({
  titleId,
  closeRef,
  layoutSelectRef,
  layouts,
  sourceId,
  onPick,
  name,
  onNameChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  dirty,
  saveBlocker,
  onSave,
  onSaveAs,
  onDelete,
  onReset,
  onExport,
  onImport,
  previewBlocker,
  onPreview,
  onClose,
  frozen = false,
}: EditorToolbarProps) {
  const nameId = useId()
  const nameErrorId = useId()
  const saveAsId = useId()
  // Both forms belong to the layout they were opened for; they close when it changes.
  const [saveAs, setSaveAs] = useState<{ sourceId: string; name: string } | null>(null)
  const [saveAsError, setSaveAsError] = useState<string | null>(null)
  const [deleteFor, setDeleteFor] = useState<string | null>(null)
  const [focusAfter, setFocusAfter] = useState<{ to: 'saveAs' | 'delete' } | null>(null)
  const saveAsButtonRef = useRef<HTMLButtonElement>(null)
  const deleteButtonRef = useRef<HTMLButtonElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const saveAsErrorId = useId()
  const confirmTextId = useId()
  const isClassic = sourceId === CLASSIC_ID
  const nameError = layoutNameError(name)
  if (saveAs !== null && saveAs.sourceId !== sourceId) {
    setSaveAs(null)
    setSaveAsError(null)
  }
  if (deleteFor !== null && deleteFor !== sourceId) setDeleteFor(null)
  const saveAsName = saveAs?.sourceId === sourceId ? saveAs.name : null
  const savedLayout = layouts.find(layout => layout.id === sourceId)
  const confirmingDelete = deleteFor === sourceId && !isClassic && savedLayout !== undefined

  useEffect(() => {
    if (confirmingDelete) keepRef.current?.focus()
  }, [confirmingDelete])
  useEffect(() => {
    if (focusAfter?.to === 'saveAs') saveAsButtonRef.current?.focus()
    if (focusAfter?.to === 'delete') deleteButtonRef.current?.focus()
  }, [focusAfter])

  const closeSaveAs = () => {
    setSaveAs(null)
    setSaveAsError(null)
    setFocusAfter({ to: 'saveAs' })
  }
  const closeDelete = () => {
    setDeleteFor(null)
    setFocusAfter({ to: 'delete' })
  }

  // Escape closes the form it was pressed in. The dialog listens on `document`, and a
  // React handler runs at the root below it, so stopping the event here keeps it from
  // stepping the whole editor back.
  const onEscapeClose = (close: () => void) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    close()
  }

  const submitSaveAs = () => {
    const candidate = (saveAsName ?? '').trim()
    const error = layoutNameError(candidate)
    if (error) return setSaveAsError(error)
    onSaveAs(candidate)
    closeSaveAs()
  }

  return (
    <header className="flex flex-col gap-2 border-b border-mtg-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={titleId} className="mr-2 text-base font-medium text-mtg-text">
          Label layout editor
        </h2>
        <select
          ref={layoutSelectRef}
          aria-label="Layout"
          disabled={frozen}
          value={sourceId}
          onChange={e => onPick(e.target.value)}
          className={`${fieldClasses} min-w-[160px] max-w-[220px]`}
        >
          <option value={CLASSIC_ID}>Classic</option>
          {layouts.map(layout => (
            <option key={layout.id} value={layout.id}>
              {layout.name}
            </option>
          ))}
        </select>
        {!isClassic && (
          <div className="flex flex-col">
            <label htmlFor={nameId} className="sr-only">
              Layout name
            </label>
            <input
              id={nameId}
              type="text"
              value={name}
              disabled={frozen}
              aria-invalid={nameError !== null}
              aria-describedby={nameError ? nameErrorId : undefined}
              onChange={e => onNameChange(e.target.value)}
              className={`${fieldClasses} w-48`}
            />
            {nameError && (
              <span id={nameErrorId} className="text-xs text-red-500">
                {nameError}
              </span>
            )}
          </div>
        )}
        <div className="ml-auto">
          <CloseIconButton onClick={onClose} buttonRef={closeRef} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={editorButtonClass}
          disabled={frozen || !canUndo}
          onClick={onUndo}
        >
          Undo
        </button>
        <button
          type="button"
          className={editorButtonClass}
          disabled={frozen || !canRedo}
          onClick={onRedo}
        >
          Redo
        </button>
        {!isClassic && (
          <button
            type="button"
            className={editorButtonClass}
            disabled={!dirty || saveBlocker !== null || nameError !== null}
            title={saveBlocker ?? undefined}
            onClick={onSave}
          >
            Save
          </button>
        )}
        <button
          type="button"
          ref={saveAsButtonRef}
          className={editorButtonClass}
          disabled={frozen || saveBlocker !== null}
          title={saveBlocker ?? undefined}
          onClick={() => {
            setSaveAs({ sourceId, name: isClassic ? 'My layout' : `${name} copy` })
            setSaveAsError(null)
          }}
        >
          Save as…
        </button>
        <button
          type="button"
          className={editorButtonClass}
          disabled={frozen || !dirty}
          onClick={onReset}
        >
          Reset
        </button>
        {!isClassic && (
          <button
            type="button"
            ref={deleteButtonRef}
            className={editorButtonClass}
            disabled={frozen}
            onClick={() => setDeleteFor(sourceId)}
          >
            Delete layout
          </button>
        )}
        <span className="mx-1 h-6 w-px bg-mtg-border" aria-hidden="true" />
        <label
          className={`${editorButtonClass} flex items-center has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-mtg-accent ${
            frozen ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
          }`}
        >
          Import…
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Import layout file"
            disabled={frozen}
            className="sr-only"
            onChange={e => {
              const file = e.target.files?.[0]
              if (file) onImport(file)
              e.target.value = ''
            }}
          />
        </label>
        <button
          type="button"
          className={editorButtonClass}
          disabled={saveBlocker !== null}
          title={saveBlocker ?? undefined}
          onClick={onExport}
        >
          Export
        </button>
        <button
          type="button"
          className={editorButtonClass}
          disabled={previewBlocker !== null}
          title={previewBlocker ?? undefined}
          onClick={onPreview}
        >
          Preview PDF
        </button>
      </div>

      {isClassic && (
        <p className="text-xs text-mtg-text-muted">
          Classic is built in: save your changes as a new layout.
        </p>
      )}

      {saveAsName !== null && (
        <form
          className="flex flex-wrap items-center gap-2"
          onKeyDown={onEscapeClose(closeSaveAs)}
          onSubmit={e => {
            e.preventDefault()
            submitSaveAs()
          }}
        >
          <label htmlFor={saveAsId} className="text-sm text-mtg-text">
            New layout name
          </label>
          <input
            id={saveAsId}
            type="text"
            value={saveAsName}
            autoFocus
            disabled={frozen}
            aria-invalid={saveAsError !== null}
            aria-describedby={saveAsError ? saveAsErrorId : undefined}
            onChange={e => setSaveAs({ sourceId, name: e.target.value })}
            className={`${fieldClasses} w-56`}
          />
          <button type="submit" disabled={frozen} className={editorButtonClass}>
            Save copy
          </button>
          <button
            type="button"
            disabled={frozen}
            className={editorButtonClass}
            onClick={closeSaveAs}
          >
            Cancel
          </button>
          {saveAsError && (
            <span id={saveAsErrorId} role="alert" className="text-xs text-red-500">
              {saveAsError}
            </span>
          )}
        </form>
      )}

      {confirmingDelete && savedLayout && (
        <div
          role="alertdialog"
          aria-label="Delete layout"
          aria-describedby={confirmTextId}
          onKeyDown={onEscapeClose(closeDelete)}
          className="flex flex-wrap items-center gap-2"
        >
          <span id={confirmTextId} className="text-sm text-mtg-text">
            Delete {savedLayout.name} from this browser?
          </span>
          <button
            type="button"
            disabled={frozen}
            className={`${editorButtonClass} text-red-500`}
            onClick={() => {
              closeDelete()
              onDelete()
            }}
          >
            Delete {savedLayout.name}
          </button>
          <button
            type="button"
            ref={keepRef}
            disabled={frozen}
            className={editorButtonClass}
            onClick={closeDelete}
          >
            Keep it
          </button>
        </div>
      )}
    </header>
  )
}
