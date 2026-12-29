import { useMemo } from 'react'
import { DEFAULT_SET_SORT, type SetSort } from '../constants/setSorts'
import type { MTGSet } from '../types'
import { filterSetsByQuery, groupSetsByType } from '../utils/grouping'
import type { SetNames } from '../utils/setNames'
import { useOpenGroups } from './useOpenGroups'

interface SetSelectionActions {
  selectedSetIds: string[]
  selectSets: (ids: string[]) => void
  deselectSets: (ids: string[]) => void
  selectAllSets: (ids: string[]) => void
  deselectAllSets: () => void
  isAllSetsSelected: (ids: string[]) => boolean
}

/** What a browser with no edited names passes: one object, so the memo below holds. */
const NO_EDITS: SetNames = {}

/**
 * The Sets tab: the sets matching the search, grouped by type, which groups are
 * open, and the group / select-all toggles.
 */
export function useSetBrowser(
  sets: MTGSet[],
  query: string,
  actions: SetSelectionActions,
  setNames: SetNames = NO_EDITS,
  sort: SetSort = DEFAULT_SET_SORT
) {
  const {
    selectedSetIds,
    selectSets,
    deselectSets,
    selectAllSets,
    deselectAllSets,
    isAllSetsSelected,
  } = actions
  const filteredSets = useMemo(
    () => filterSetsByQuery(sets, query, setNames),
    [sets, query, setNames]
  )
  const groupedSets = useMemo(
    () => groupSetsByType(filteredSets, sort, setNames),
    [filteredSets, sort, setNames]
  )
  const allGroupedSets = useMemo(() => groupSetsByType(sets), [sets])
  const { openGroups, toggleGroup, resetManualGroups } = useOpenGroups(
    query,
    groupedSets,
    allGroupedSets,
    selectedSetIds
  )

  const allSelected = isAllSetsSelected(filteredSets.map(s => s.id))

  // During a search the button acts on the matching sets only, leaving the
  // rest of the selection alone; otherwise it selects every listed set or
  // clears the selection.
  const toggleAll = () => {
    const allSetIds = filteredSets.map(set => set.id)
    const searching = query.trim() !== ''
    if (isAllSetsSelected(allSetIds)) {
      if (searching) deselectSets(allSetIds)
      else deselectAllSets()
    } else if (searching) {
      selectSets(allSetIds)
    } else {
      selectAllSets(allSetIds)
    }
    resetManualGroups()
  }

  const selectGroup = (_groupName: string, setIds: string[]) => {
    const groupSelected = setIds.every(id => selectedSetIds.includes(id))
    if (groupSelected) {
      deselectSets(setIds)
    } else {
      selectSets(setIds)
    }
    resetManualGroups()
  }

  return { filteredSets, groupedSets, openGroups, toggleGroup, selectGroup, toggleAll, allSelected }
}
