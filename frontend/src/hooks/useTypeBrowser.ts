import { useMemo, useState } from 'react'
import { allDividerTypeIds, splitDividerTypeId } from '../utils/dividerTypes'
import { filterTypesByQuery } from '../utils/grouping'
import { useSearchSettled } from './useSearchSettled'

interface TypeSelectionActions {
  selectedTypeIds: string[]
  selectTypes: (ids: string[]) => void
  deselectTypes: (ids: string[]) => void
  selectAllTypes: (ids: string[]) => void
  deselectAllTypes: () => void
}

/**
 * The Types tab: the card types matching the search, which color groups are
 * open, and the group / select-all toggles (which also open or close groups).
 * Once typing in the search pauses, every matching group is shown open, as on the Sets tab.
 */
export function useTypeBrowser(
  cardTypes: Record<string, string[]>,
  query: string,
  actions: TypeSelectionActions
) {
  const { selectedTypeIds, selectTypes, deselectTypes, selectAllTypes, deselectAllTypes } = actions
  // Open the colors holding a restored selection, so a reload shows the ticked
  // types rather than a wall of collapsed groups (the Sets tab does the same).
  const [manualOpenGroups, setManualOpenGroups] = useState<Set<string>>(
    () =>
      new Set(
        selectedTypeIds
          .map(id => splitDividerTypeId(id)?.color)
          .filter((color): color is string => Boolean(color))
      )
  )

  const filteredTypes = useMemo(() => filterTypesByQuery(cardTypes, query), [cardTypes, query])
  const searching = query.trim() !== ''
  const searchSettled = useSearchSettled(query)
  // Select All acts on what is listed: every type, or the search matches.
  const listedTypeIds = useMemo(() => allDividerTypeIds(filteredTypes), [filteredTypes])
  const allSelected =
    listedTypeIds.length > 0 && listedTypeIds.every(id => selectedTypeIds.includes(id))
  const openGroups = useMemo(
    () => (searchSettled ? new Set(Object.keys(filteredTypes)) : manualOpenGroups),
    [searchSettled, filteredTypes, manualOpenGroups]
  )

  const toggleGroup = (groupName: string) => {
    setManualOpenGroups(prev => {
      const next = new Set(prev)
      if (next.has(groupName)) {
        next.delete(groupName)
      } else {
        next.add(groupName)
      }
      return next
    })
  }

  const selectGroup = (groupName: string, typeIds: string[]) => {
    const groupSelected = typeIds.every(id => selectedTypeIds.includes(id))
    if (groupSelected) {
      deselectTypes(typeIds)
      // Close the group when deselecting
      setManualOpenGroups(prev => {
        const next = new Set(prev)
        next.delete(groupName)
        return next
      })
    } else {
      selectTypes(typeIds)
      // Open the group when selecting
      setManualOpenGroups(prev => new Set([...prev, groupName]))
    }
  }

  // During a search, only the matching types are added or removed and the
  // rest of the selection is kept.
  const toggleAll = () => {
    const listedColors = Object.keys(filteredTypes)
    if (allSelected) {
      if (searching) {
        deselectTypes(listedTypeIds)
      } else {
        deselectAllTypes()
        setManualOpenGroups(new Set())
      }
    } else {
      if (searching) selectTypes(listedTypeIds)
      else selectAllTypes(listedTypeIds)
      setManualOpenGroups(prev => new Set([...prev, ...listedColors]))
    }
  }

  return {
    filteredTypes,
    listedTypeIds,
    openGroups,
    toggleGroup,
    selectGroup,
    toggleAll,
    allSelected,
  }
}
