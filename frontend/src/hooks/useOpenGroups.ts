import { useState, useMemo, useCallback } from 'react'
import type { MTGSet } from '../types'
import { useSearchSettled } from './useSearchSettled'

/**
 * Which groups are open: those the user toggled or, until then, the ones holding a selected
 * set. Those are looked up in `allGroupedSets`, not the search matches in `groupedSets`, so
 * that a group doesn't fold while typing just because the search hides its selected set.
 */
export function useOpenGroups(
  searchQuery: string,
  groupedSets: Record<string, MTGSet[]>,
  allGroupedSets: Record<string, MTGSet[]>,
  selectedSetIds: string[]
) {
  const [manualOpenGroups, setManualOpenGroups] = useState<Set<string> | null>(null)
  const searchSettled = useSearchSettled(searchQuery)

  const openGroups = useMemo(() => {
    if (searchSettled) {
      return new Set(Object.keys(groupedSets))
    }
    if (manualOpenGroups !== null) return manualOpenGroups
    if (selectedSetIds.length > 0) {
      const selected = new Set(selectedSetIds)
      const groupsToOpen = new Set<string>()
      for (const [groupName, groupSets] of Object.entries(allGroupedSets)) {
        if (groupSets.some(set => selected.has(set.id))) {
          groupsToOpen.add(groupName)
        }
      }
      return groupsToOpen
    }
    return new Set<string>()
  }, [searchSettled, manualOpenGroups, groupedSets, allGroupedSets, selectedSetIds])

  const toggleGroup = useCallback(
    (groupName: string) => {
      setManualOpenGroups(prev => {
        const base = prev ?? openGroups
        const next = new Set(base)
        if (next.has(groupName)) {
          next.delete(groupName)
        } else {
          next.add(groupName)
        }
        return next
      })
    },
    [openGroups]
  )

  const resetManualGroups = useCallback(() => {
    setManualOpenGroups(null)
  }, [])

  return { openGroups, toggleGroup, resetManualGroups }
}
