import { memo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { MTGSet } from '../../types'
import { ChecklistItem } from '../GroupedChecklist/ChecklistItem'
import { PencilIcon, ResetIcon, TagIcon } from '../icons'
import { SetNameField } from './SetNameField'

interface SetItemProps {
  set: MTGSet
  /** The name shown and printed: the user's, or the set's default. */
  name: string
  /** Whether the user gave it that name. */
  isEdited: boolean
  isSelected: boolean
  quantity: number
  showQuantityInput: boolean
  onToggle: (setId: string) => void
  onQuantityChange: (setId: string, quantity: number) => void
  /** Both return false when the change couldn't be stored. */
  onRename: (set: MTGSet, text: string) => boolean
  onResetName: (setId: string) => boolean
  /** The set symbol as a `data:` URI (see useSetIcons). */
  iconUri?: string
  iconsLoaded?: boolean
}

/** A set's checkbox row, with the set symbol beside its name, which can be edited. */
export const SetItem = memo(function SetItem({
  set,
  name,
  isEdited,
  onRename,
  onResetName,
  iconUri,
  iconsLoaded,
  ...rest
}: SetItemProps) {
  const [editing, setEditing] = useState(false)
  const pencilRef = useRef<HTMLButtonElement>(null)
  const iconSrc =
    iconUri ??
    (iconsLoaded
      ? set.icon_svg_uri // icons loaded but this set wasn't cached — use fallback
      : undefined) // still loading — don't trigger Scryfall requests

  /** Renders an update made by a control that may go away, keeping focus close by. */
  const updateAndRefocus = (update: () => boolean) => {
    // Looked up first: the update can hide the whole row from a search, control and all.
    const main = document.activeElement?.closest('main')
    let done = false
    // The pencil has to be back on the page before it can take focus.
    flushSync(() => {
      done = update()
    })
    if (done) (pencilRef.current ?? main)?.focus()
  }

  const closeEditor = (refocus: boolean) => {
    // Blur: focus has already gone where the user sent it.
    if (!refocus) setEditing(false)
    else
      updateAndRefocus(() => {
        setEditing(false)
        return true
      })
  }

  return (
    <ChecklistItem
      id={set.id}
      inputId={`set-${set.id}`}
      name={name}
      // The list cuts long names off, so the tooltip has to hold the whole of the shown one.
      title={name === set.name ? name : `${name} (${set.name})`}
      icon={
        iconSrc && (
          <img
            src={iconSrc}
            alt=""
            width={20}
            height={20}
            loading="lazy"
            className="set-icon w-5 h-5 mr-1 flex-shrink-0"
          />
        )
      }
      mark={
        isEdited && (
          <span
            role="img"
            aria-label="Edited name"
            className="ml-1.5 shrink-0 text-mtg-accent-text"
          >
            <TagIcon size={14} />
          </span>
        )
      }
      editor={
        editing ? (
          <SetNameField
            officialName={set.name}
            name={name}
            onSave={text => onRename(set, text)}
            onClose={closeEditor}
          />
        ) : undefined
      }
      actions={
        !editing && (
          <>
            {isEdited && (
              <button
                type="button"
                // The button goes away with the edit.
                onClick={() => updateAndRefocus(() => onResetName(set.id))}
                aria-label={`Reset ${name}`}
                title="Reset to the default name"
                className="btn btn-ghost size-7 shrink-0 px-0"
              >
                <ResetIcon size={14} />
              </button>
            )}
            <button
              ref={pencilRef}
              type="button"
              onClick={() => setEditing(true)}
              data-track="rename-set"
              aria-label={`Rename ${name}`}
              title="Rename"
              className="btn btn-ghost size-7 shrink-0 px-0"
            >
              <PencilIcon size={14} />
            </button>
          </>
        )
      }
      {...rest}
    />
  )
})
