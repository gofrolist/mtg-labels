import { useCallback, useState } from 'react'
import { DEFAULT_SET_SORT, SET_SORT_IDS, type SetSort } from '../constants/setSorts'
import { isOneOf } from '../utils/guards'
import { getStorageItem, setStorageItem } from '../utils/localStorage'

const STORAGE_KEY = 'set-sort'

function readStored(): SetSort {
  const stored = getStorageItem(STORAGE_KEY)
  return isOneOf(stored, SET_SORT_IDS) ? stored : DEFAULT_SET_SORT
}

/** The order sets are listed and printed in, remembered in localStorage. */
export function useSetSort() {
  const [setSort, setState] = useState<SetSort>(readStored)
  const setSetSort = useCallback((sort: SetSort) => {
    setState(sort)
    setStorageItem(STORAGE_KEY, sort)
  }, [])
  return { setSort, setSetSort }
}
