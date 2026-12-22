import { useCallback, useEffect, useState } from 'react'
import type { MTGSet } from '../types'
import { isRecord } from '../utils/guards'
import {
  getStorageItem,
  removeStorageItem,
  setStorageItem,
  STORAGE_PREFIX,
} from '../utils/localStorage'
import { cleanSetName, defaultSetName, type SetNames } from '../utils/setNames'

const STORAGE_KEY = 'set-names'

function readStored(): SetNames {
  const stored = getStorageItem(STORAGE_KEY)
  const names: SetNames = {}
  if (!isRecord(stored)) return names
  // Keep every usable name; one bad entry shouldn't cost the rest.
  for (const [id, value] of Object.entries(stored)) {
    const name = typeof value === 'string' ? cleanSetName(value) : ''
    if (name) names[id] = name
  }
  return names
}

function store(names: SetNames): boolean {
  return Object.keys(names).length === 0
    ? removeStorageItem(STORAGE_KEY)
    : setStorageItem(STORAGE_KEY, names)
}

/**
 * The names the user gave sets, in localStorage (shared by every tab). Only edits are
 * stored, so a default name that changes later reaches everyone who didn't edit that set.
 * Like useLabelLayouts, a change starts from what storage holds now, and the state only
 * follows a write that succeeded: the functions return false when it didn't.
 */
export function useSetNames() {
  const [setNames, setSetNames] = useState<SetNames>(readStored)

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === `${STORAGE_PREFIX}${STORAGE_KEY}`) {
        setSetNames(readStored())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  /** Gives the set this name, or its default back when `name` is undefined. */
  const change = useCallback((setId: string, name: string | undefined): boolean => {
    const { [setId]: current, ...others } = readStored()
    const next = name === undefined ? others : { ...others, [setId]: name }
    // Nothing to write, so full or disabled storage is no problem.
    if (current !== name && !store(next)) return false
    setSetNames(next)
    return true
  }, [])

  const renameSet = useCallback(
    (set: MTGSet, text: string): boolean => {
      const name = cleanSetName(text)
      // Cleaned like the text: an untouched default longer than the limit is no edit.
      const unchanged = name === cleanSetName(defaultSetName(set))
      return change(set.id, name && !unchanged ? name : undefined)
    },
    [change]
  )

  const resetSetName = useCallback((setId: string) => change(setId, undefined), [change])

  const resetAllSetNames = useCallback((): boolean => {
    if (!store({})) return false
    setSetNames({})
    return true
  }, [])

  return { setNames, renameSet, resetSetName, resetAllSetNames }
}
