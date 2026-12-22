import { useId, useRef } from 'react'
import { flushSync } from 'react-dom'
import type { MTGSet } from '../../types'
import type { SetNames } from '../../utils/setNames'
import { ResetIcon } from '../icons'
import { SettingsCard } from '../TemplateCustomizer/SettingsCard'

interface SetNamesCardProps {
  allSets: MTGSet[]
  /** The names the user gave sets. */
  setNames: SetNames
  /** Returns false when the change could not be saved. */
  onReset: (setId: string) => boolean
  onResetAll: () => boolean
}

/** The sets the user renamed, and the way back to their default names. */
export function SetNamesCard({ allSets, setNames, onReset, onResetAll }: SetNamesCardProps) {
  const idPrefix = useId()
  const groupRef = useRef<HTMLDivElement>(null)
  const renamed = allSets
    .flatMap(set => {
      const name = setNames[set.id]
      return name === undefined ? [] : [{ id: set.id, name, officialName: set.name }]
    })
    .sort((a, b) => a.name.localeCompare(b.name))

  // Focus goes where the user's next key press is useful: the reset button of the row that took
  // the pressed one's place, or the group when no row is left. The reset renders first, so the
  // button it removed is gone and the one that replaces it can be found.
  const focusReset = (setId: string | undefined) => {
    const group = groupRef.current
    if (!group) return
    const button = Array.from(
      group.querySelectorAll<HTMLButtonElement>('button[data-set-id]')
    ).find(b => b.dataset.setId === setId)
    const target = button ?? group
    target.focus()
  }

  const resetName = (index: number, setId: string) => {
    if (!flushSync(() => onReset(setId))) return
    const rest = renamed.filter(row => row.id !== setId)
    focusReset(rest[Math.min(index, rest.length - 1)]?.id)
  }

  const resetAllNames = () => {
    if (flushSync(() => onResetAll())) focusReset(undefined)
  }

  return (
    <SettingsCard title="Set Names">
      <div
        ref={groupRef}
        role="group"
        aria-label="Set names"
        tabIndex={-1}
        className="outline-none"
      >
        {Object.keys(setNames).length === 0 ? (
          <p className="hint">
            Click the pencil beside a set to change the name on its labels. The sets you rename are
            listed here.
          </p>
        ) : (
          <>
            {allSets.length === 0 ? (
              // Loading or failed: nothing to tell yet about which sets are gone.
              <p className="hint">Your renamed sets appear here once the set list has loaded.</p>
            ) : renamed.length === 0 ? (
              <p className="hint">The sets you renamed aren&apos;t in the current set list.</p>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1">
                {renamed.map(({ id, name, officialName }, index) => {
                  const officialId = `${idPrefix}-${id}`
                  return (
                    <li key={id} className="flex items-center gap-2 px-1">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-base" title={name}>
                          {name}
                        </p>
                        <p id={officialId} className="hint truncate" title={officialName}>
                          {officialName}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-set-id={id}
                        onClick={() => resetName(index, id)}
                        aria-label={`Reset ${name}`}
                        aria-describedby={officialId}
                        title="Reset to the default name"
                        className="btn btn-ghost size-7 shrink-0 px-0"
                      >
                        <ResetIcon size={14} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
            <button type="button" onClick={resetAllNames} className="btn mt-3">
              Reset all names
            </button>
          </>
        )}
      </div>
    </SettingsCard>
  )
}
