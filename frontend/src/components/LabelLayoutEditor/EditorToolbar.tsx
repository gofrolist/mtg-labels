import { useId, useState, type RefObject } from 'react'
import { CLASSIC_ID, type LabelLayout } from '../../types/labelLayout'
import { layoutNameError } from '../../utils/layoutValidation'
import { inputClasses } from '../TemplateCustomizer/NumField'
import { CloseIconButton } from '../Modal/ModalFrame'
import { editorButtonClass } from './controls'

interface EditorToolbarProps {
  titleId: string
  closeRef: RefObject<HTMLButtonElement | null>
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
}

export function EditorToolbar({
  titleId,
  closeRef,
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
}: EditorToolbarProps) {
  const nameId = useId()
  const nameErrorId = useId()
  const saveAsId = useId()
  const [saveAsName, setSaveAsName] = useState<string | null>(null)
  const [saveAsError, setSaveAsError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const isClassic = sourceId === CLASSIC_ID
  const nameError = layoutNameError(name)

  const submitSaveAs = () => {
    const candidate = (saveAsName ?? '').trim()
    const error = layoutNameError(candidate)
    if (error) return setSaveAsError(error)
    onSaveAs(candidate)
    setSaveAsName(null)
    setSaveAsError(null)
  }

  return (
    <header className="flex flex-col gap-2 border-b border-mtg-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={titleId} className="mr-2 text-base font-medium text-mtg-text">
          Label layout editor
        </h2>
        <select
          aria-label="Layout"
          value={sourceId}
          onChange={e => onPick(e.target.value)}
          className={`${inputClasses} w-auto max-w-[220px]`}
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
              aria-invalid={nameError !== null}
              aria-describedby={nameError ? nameErrorId : undefined}
              onChange={e => onNameChange(e.target.value)}
              className={`${inputClasses} w-48`}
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
        <button type="button" className={editorButtonClass} disabled={!canUndo} onClick={onUndo}>
          Undo
        </button>
        <button type="button" className={editorButtonClass} disabled={!canRedo} onClick={onRedo}>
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
          className={editorButtonClass}
          disabled={saveBlocker !== null}
          title={saveBlocker ?? undefined}
          onClick={() => {
            setSaveAsName(isClassic ? 'My layout' : `${name} copy`)
            setSaveAsError(null)
          }}
        >
          Save as…
        </button>
        <button type="button" className={editorButtonClass} disabled={!dirty} onClick={onReset}>
          Reset
        </button>
        {!isClassic && (
          <button
            type="button"
            className={editorButtonClass}
            onClick={() => setConfirmingDelete(true)}
          >
            Delete layout
          </button>
        )}
        <span className="mx-1 h-6 w-px bg-mtg-border" aria-hidden="true" />
        <label
          className={`${editorButtonClass} flex cursor-pointer items-center has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-mtg-accent`}
        >
          Import…
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Import layout file"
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
            onChange={e => setSaveAsName(e.target.value)}
            className={`${inputClasses} w-56`}
          />
          <button type="submit" className={editorButtonClass}>
            Save copy
          </button>
          <button type="button" className={editorButtonClass} onClick={() => setSaveAsName(null)}>
            Cancel
          </button>
          {saveAsError && <span className="text-xs text-red-500">{saveAsError}</span>}
        </form>
      )}

      {confirmingDelete && (
        <div
          role="alertdialog"
          aria-label="Delete layout"
          className="flex flex-wrap items-center gap-2"
        >
          <span className="text-sm text-mtg-text">Delete {name} from this browser?</span>
          <button
            type="button"
            className={`${editorButtonClass} text-red-500`}
            autoFocus
            onClick={() => {
              setConfirmingDelete(false)
              onDelete()
            }}
          >
            Delete {name}
          </button>
          <button
            type="button"
            className={editorButtonClass}
            onClick={() => setConfirmingDelete(false)}
          >
            Keep it
          </button>
        </div>
      )}
    </header>
  )
}
