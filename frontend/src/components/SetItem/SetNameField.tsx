import { useId, useState } from 'react'
import { STORAGE_ERROR } from '../../hooks/useLabelLayouts'
import { limitSetName } from '../../utils/setNames'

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
        onFocus={e => e.target.select()}
        value={draft}
        onChange={e => setDraft(limitSetName(e.target.value))}
        onBlur={() => save(false)}
        onKeyDown={e => {
          // While an input method composes, Enter and Escape are its own.
          if (e.nativeEvent.isComposing) return
          if (e.key !== 'Enter' && e.key !== 'Escape') return
          // Closing moves focus to the pencil, which this same key press would then click.
          e.preventDefault()
          if (e.key === 'Enter') save(true)
          else onClose(true)
        }}
        aria-label={`Name for ${officialName}`}
        aria-invalid={failed}
        aria-describedby={failed ? errorId : undefined}
        className="field h-7 w-full px-1.5 py-0.5"
      />
      {failed && (
        <p id={errorId} role="alert" className="hint hint-danger mt-1">
          {STORAGE_ERROR}
        </p>
      )}
    </div>
  )
}
