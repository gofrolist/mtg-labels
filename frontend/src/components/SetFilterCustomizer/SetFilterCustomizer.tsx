import { useId, useMemo } from 'react'
import { GAME } from '@game'
import type { MTGSet, SetFilterPreferences } from '../../types'
import type { SetNames } from '../../utils/setNames'
import { getSetTypeMeta } from '../../utils/setTypes'
import { DEFAULT_IGNORED_SET_CODES, SET_FILTER_PANEL_ID } from '../../constants/setFilterDefaults'
import { NumberInput } from '../NumberInput/NumberInput'
import { CheckRow } from '../GroupedChecklist/CheckRow'
import { SettingsCard } from '../TemplateCustomizer/SettingsCard'
import { SetNamesCard } from './SetNamesCard'

interface SetFilterCustomizerProps {
  isOpen: boolean
  preferences: SetFilterPreferences
  allSets: MTGSet[]
  onActiveSetTypesChange: (types: string[]) => void
  onIgnoredSetCodesChange: (codes: string[]) => void
  onMinimumSetSizeChange: (size: number) => void
  onReset: () => void
  setNames: SetNames
  onResetSetName: (setId: string) => boolean
  onResetAllSetNames: () => boolean
}

const SIZE_INPUT_MIN = 0
const SIZE_INPUT_MAX = 1000

export function SetFilterCustomizer({
  isOpen,
  preferences,
  allSets,
  onActiveSetTypesChange,
  onIgnoredSetCodesChange,
  onMinimumSetSizeChange,
  onReset,
  setNames,
  onResetSetName,
  onResetAllSetNames,
}: SetFilterCustomizerProps) {
  const minSizeId = useId()

  // Union of known set types and any set_type observed in the data.
  const setTypeKeys = useMemo(() => {
    const keys = new Set<string>(GAME.setTypes.map(t => t.key))
    for (const s of allSets) keys.add(s.set_type)
    return [...keys].sort()
  }, [allSets])

  // Map of set code → set, for resolving ignored-set names.
  const setByCode = useMemo(() => {
    const map: Record<string, MTGSet> = {}
    for (const s of allSets) map[s.code.toLowerCase()] = s
    return map
  }, [allSets])

  // Union of default-ignored codes and any user-added codes already in prefs.
  const ignoredCodeRows = useMemo(() => {
    const codes = new Set<string>(DEFAULT_IGNORED_SET_CODES)
    for (const c of preferences.ignoredSetCodes) codes.add(c)
    return [...codes].sort()
  }, [preferences.ignoredSetCodes])

  const activeTypeSet = useMemo(
    () => new Set(preferences.activeSetTypes),
    [preferences.activeSetTypes]
  )
  const ignoredCodeSet = useMemo(
    () => new Set(preferences.ignoredSetCodes.map(c => c.toLowerCase())),
    [preferences.ignoredSetCodes]
  )

  const toggleSetType = (key: string) => {
    if (activeTypeSet.has(key)) {
      onActiveSetTypesChange(preferences.activeSetTypes.filter(t => t !== key))
    } else {
      onActiveSetTypesChange([...preferences.activeSetTypes, key])
    }
  }

  const toggleIgnoredCode = (code: string) => {
    const lower = code.toLowerCase()
    if (ignoredCodeSet.has(lower)) {
      onIgnoredSetCodesChange(preferences.ignoredSetCodes.filter(c => c.toLowerCase() !== lower))
    } else {
      onIgnoredSetCodesChange([...preferences.ignoredSetCodes, lower])
    }
  }

  return (
    <div
      id={SET_FILTER_PANEL_ID}
      className="disclosure disclosure-enter bg-mtg-section-bg border-b border-mtg-border"
      // The collapsed panel stays in the DOM so it can animate open; inert folds it
      // and keeps its controls out of the tab order and accessibility tree.
      inert={!isOpen}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="container mx-auto px-4 py-4">
          <div className="flex flex-col gap-4">
            {/* Set Types */}
            <SettingsCard title={GAME.wording.setTypes}>
              <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-1">
                {setTypeKeys.map(key => {
                  const meta = getSetTypeMeta(key)
                  const checked = activeTypeSet.has(key)
                  const inputId = `set-type-${key}`
                  return (
                    <li key={key}>
                      <CheckRow
                        inputId={inputId}
                        name={meta.label}
                        title={meta.description || meta.label}
                        checked={checked}
                        onChange={() => toggleSetType(key)}
                      />
                    </li>
                  )
                })}
              </ul>
            </SettingsCard>

            {/* Ignored Sets */}
            {ignoredCodeRows.length > 0 && (
              <SettingsCard title="Ignored Sets">
                <p className="hint mb-3">Uncheck a row to include that set in the list.</p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-1">
                  {ignoredCodeRows.map(code => {
                    const checked = ignoredCodeSet.has(code.toLowerCase())
                    const set = setByCode[code.toLowerCase()]
                    const name = set ? set.name : code.toUpperCase()
                    const inputId = `ignored-set-${code}`
                    return (
                      <li key={code}>
                        <CheckRow
                          inputId={inputId}
                          name={name}
                          title={`${name} (${code})`}
                          checked={checked}
                          onChange={() => toggleIgnoredCode(code)}
                        />
                      </li>
                    )
                  })}
                </ul>
              </SettingsCard>
            )}
          </div>

          {/* Minimum Set Size */}
          <div className="card mt-4 max-w-md">
            <label htmlFor={minSizeId} className="card-title mb-2">
              Minimum set size
            </label>
            <p className="hint mb-2">Hide sets with fewer cards than this.</p>
            <NumberInput
              id={minSizeId}
              integer
              min={SIZE_INPUT_MIN}
              max={SIZE_INPUT_MAX}
              value={preferences.minimumSetSize}
              onValueChange={onMinimumSetSizeChange}
              aria-label="Minimum set size"
              className="field w-32"
            />
          </div>

          <div className="mt-4">
            <button type="button" onClick={onReset} data-track="filters-reset" className="btn">
              Reset to defaults
            </button>
          </div>

          {/* Not a filter, so below their reset button, which leaves names alone. */}
          <div className="mt-4 border-t border-mtg-border pt-4">
            <SetNamesCard
              allSets={allSets}
              setNames={setNames}
              onReset={onResetSetName}
              onResetAll={onResetAllSetNames}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
