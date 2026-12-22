import type { MTGSet } from '../../types'
import type { SetNames } from '../../utils/setNames'
import { ResetIcon } from '../icons'
import { SettingsCard } from '../TemplateCustomizer/SettingsCard'

interface SetNamesCardProps {
  allSets: MTGSet[]
  /** The names the user gave sets. */
  setNames: SetNames
  onReset: (setId: string) => void
  onResetAll: () => void
}

/** The sets the user renamed, and the way back to their default names. */
export function SetNamesCard({ allSets, setNames, onReset, onResetAll }: SetNamesCardProps) {
  const renamed = allSets
    .flatMap(set => {
      const name = setNames[set.id]
      return name === undefined ? [] : [{ id: set.id, name, officialName: set.name }]
    })
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <SettingsCard title="Set Names">
      {Object.keys(setNames).length === 0 ? (
        <p className="hint">
          Click the pencil beside a set to change the name on its labels. The sets you rename are
          listed here.
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1">
            {renamed.map(({ id, name, officialName }) => (
              <li key={id} className="flex items-center gap-2 px-1">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base" title={name}>
                    {name}
                  </p>
                  <p className="hint truncate" title={officialName}>
                    {officialName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onReset(id)}
                  aria-label={`Reset ${name}`}
                  title="Reset to the default name"
                  className="btn btn-ghost size-7 shrink-0 px-0"
                >
                  <ResetIcon size={14} />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={onResetAll} className="btn mt-3">
            Reset all names
          </button>
        </>
      )}
    </SettingsCard>
  )
}
