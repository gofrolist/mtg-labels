import { useState, useMemo, useCallback } from 'react'
import type { MTGSet } from '../types'
import { useSearchSettled } from './useSearchSettled'

export function useOpenGroups(
  searchQuery: string,
  groupedSets: Record<string, MTGSet[]>,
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
      for (const [groupName, groupSets] of Object.entries(groupedSets)) {
        if (groupSets.some(set => selected.has(set.id))) {
          groupsToOpen.add(groupName)
        }
      }
      return groupsToOpen
    }
    return new Set<string>()
  }, [searchSettled, manualOpenGroups, groupedSets, selectedSetIds])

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
