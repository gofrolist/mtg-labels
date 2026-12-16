import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SetFilterPreferences } from '../types'
import { getStorageItem, removeStorageItem, setStorageItem } from '../utils/localStorage'
import { isFiniteNumber, isRecord, isStringArray } from '../utils/guards'
import {
  DEFAULT_SET_TYPES,
  DEFAULT_IGNORED_SET_CODES,
  DEFAULT_MINIMUM_SET_SIZE,
} from '../constants/setFilterDefaults'

export const STORAGE_KEY = 'set-filter-preferences'

/**
 * Only the fields the user changed are stored. The rest come from the current
 * defaults on every load, so a set type or ignored code added to the defaults
 * later reaches users who once changed only, say, the minimum size.
 */
type Overrides = Partial<SetFilterPreferences>

function buildDefaults(): SetFilterPreferences {
  return {
    activeSetTypes: [...DEFAULT_SET_TYPES],
    ignoredSetCodes: [...DEFAULT_IGNORED_SET_CODES],
    minimumSetSize: DEFAULT_MINIMUM_SET_SIZE,
  }
}

function sameItems(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a)
  return b.every(item => set.has(item))
}

/** Drops overrides that equal the current defaults: they'd only freeze them. */
function withoutDefaults(overrides: Overrides): Overrides {
  const defaults = buildDefaults()
  const result: Overrides = {}
  if (overrides.activeSetTypes && !sameItems(overrides.activeSetTypes, defaults.activeSetTypes)) {
    result.activeSetTypes = overrides.activeSetTypes
  }
  if (
    overrides.ignoredSetCodes &&
    !sameItems(overrides.ignoredSetCodes, defaults.ignoredSetCodes)
  ) {
    result.ignoredSetCodes = overrides.ignoredSetCodes
  }
  if (
    overrides.minimumSetSize !== undefined &&
    overrides.minimumSetSize !== defaults.minimumSetSize
  ) {
    result.minimumSetSize = overrides.minimumSetSize
  }
  return result
}

/** Keeps each stored field that parses; a bad one falls back to its default alone. */
function readOverrides(): Overrides {
  const stored = getStorageItem(STORAGE_KEY)
  if (stored === null) return {}
  if (!isRecord(stored)) {
    console.warn('Invalid set filter preferences in localStorage; using defaults')
    return {}
  }
  const overrides: Overrides = {}
  const invalid: string[] = []
  if ('activeSetTypes' in stored) {
    if (isStringArray(stored.activeSetTypes)) overrides.activeSetTypes = stored.activeSetTypes
    else invalid.push('activeSetTypes')
  }
  if ('ignoredSetCodes' in stored) {
    if (isStringArray(stored.ignoredSetCodes)) overrides.ignoredSetCodes = stored.ignoredSetCodes
    else invalid.push('ignoredSetCodes')
  }
  if ('minimumSetSize' in stored) {
    if (isFiniteNumber(stored.minimumSetSize)) overrides.minimumSetSize = stored.minimumSetSize
    else invalid.push('minimumSetSize')
  }
  if (invalid.length > 0) {
    console.warn(
      `Invalid set filter preferences in localStorage (${invalid.join(', ')}); using defaults for those`
    )
  }
  return withoutDefaults(overrides)
}

function persist(overrides: Overrides): void {
  if (Object.keys(overrides).length === 0) removeStorageItem(STORAGE_KEY)
  else setStorageItem(STORAGE_KEY, overrides)
}

export function useSetFilterPreferences() {
  const [overrides, setOverrides] = useState<Overrides>(readOverrides)
  const preferences = useMemo<SetFilterPreferences>(
    () => ({ ...buildDefaults(), ...overrides }),
    [overrides]
  )

  // Also runs on mount, which rewrites a snapshot stored by an older version
  // without the fields that equal today's defaults.
  useEffect(() => persist(overrides), [overrides])

  // Functional update, so two changes in one event both land.
  const update = useCallback((change: Overrides) => {
    setOverrides(prev => withoutDefaults({ ...prev, ...change }))
  }, [])

  const setActiveSetTypes = useCallback(
    (types: string[]) => update({ activeSetTypes: types }),
    [update]
  )

  const setIgnoredSetCodes = useCallback(
    (codes: string[]) => update({ ignoredSetCodes: codes }),
    [update]
  )

  const setMinimumSetSize = useCallback(
    (size: number) => update({ minimumSetSize: size }),
    [update]
  )

  const reset = useCallback(() => setOverrides({}), [])

  return {
    preferences,
    setActiveSetTypes,
    setIgnoredSetCodes,
    setMinimumSetSize,
    reset,
  }
}

export type SetFilterPreferencesApi = ReturnType<typeof useSetFilterPreferences>
