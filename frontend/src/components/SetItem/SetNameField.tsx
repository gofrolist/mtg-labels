import { useId, useRef, useState } from 'react'
import { STORAGE_ERROR } from '../../hooks/useLabelLayouts'
import { canPrintOnLabels } from '../../utils/printableText'
import { cleanSetName, limitSetName } from '../../utils/setNames'

export const UNPRINTABLE_NAME = "Some characters can't be printed on labels."

interface SetNameFieldProps {
  /** Scryfall's name, which says what set the field is for. */
  officialName: string
  name: string
  /** Returns false when the name couldn't be stored. */
  onSave: (text: string) => boolean
  /** `refocus`: the keyboard closed it, so focus shouldn't be lost with the field. */
  onClose: (refocus: boolean) => void
}

/** The text field that replaces a set's name while it is edited. */
export function SetNameField({ officialName, name, onSave, onClose }: SetNameFieldProps) {
  const [draft, setDraft] = useState(name)
  const [failed, setFailed] = useState(false)
  const errorId = useId()
  const warningId = useId()
  // Only a warning: the name is still saved, as the list can show it.
  const unprintable = !canPrintOnLabels(cleanSetName(draft))
  const hasSelected = useRef(false)

  const save = (refocus: boolean) => {
    if (onSave(draft)) onClose(refocus)
    else setFailed(true)
  }

  return (
    <div className="min-w-0 flex-1">
      <input
        type="text"
        // Opened by the pencil button: typing is what comes next.
        autoFocus
        onFocus={e => {
          // Only at first: after a trip to another window, the next key mustn't replace the draft.
          if (!hasSelected.current) e.target.select()
          hasSelected.current = true
        }}
        value={draft}
        onChange={e => setDraft(limitSetName(e.target.value))}
        onBlur={e => {
          // Still the active element: the window lost focus, not the field.
          if (document.activeElement !== e.currentTarget) save(false)
        }}
        onKeyDown={e => {
          // While an input method composes, Enter and Escape are its own.
          // Safari ends a composition with isComposing false, but still key code 229.
          if (e.nativeEvent.isComposing || e.keyCode === 229) return
          if (e.key !== 'Enter' && e.key !== 'Escape') return
          // Closing moves focus to the pencil, which this same key press would then click.
          e.preventDefault()
          if (e.key === 'Enter') save(true)
          else onClose(true)
        }}
        aria-label={`Name for ${officialName}`}
        aria-invalid={failed}
        aria-describedby={
          [failed && errorId, unprintable && warningId].filter(Boolean).join(' ') || undefined
        }
        className="field h-7 w-full px-1.5 py-0.5"
      />
      {/* Always there while editing: screen readers announce only changes to a status. */}
      <div role="status">
        {unprintable && (
          <p id={warningId} className="hint hint-warning mt-1">
            {UNPRINTABLE_NAME}
          </p>
        )}
      </div>
      {failed && (
        <p id={errorId} role="alert" className="hint hint-danger mt-1">
          {STORAGE_ERROR}
        </p>
      )}
    </div>
  )
}
