import type { MTGSet } from '../../types'
import { GroupedChecklist } from '../GroupedChecklist/GroupedChecklist'
import { getSetTypeMeta } from '../../constants/setTypes'
import { SetItem } from '../SetItem/SetItem'

interface SetListProps {
  groupedSets: Record<string, MTGSet[]>
  selectedSetIds: string[]
  quantities: Record<string, number>
  useCustomQuantity: boolean
  onToggleSet: (setId: string) => void
  onQuantityChange: (setId: string, quantity: number) => void
  openGroups?: Set<string>
  onToggleGroup?: (groupName: string) => void
  onSelectGroup?: (groupName: string, setIds: string[]) => void
  /** Set id → icon data URI; undefined while the icons are loading. */
  setIconsMap?: Record<string, string>
}

const setId = (set: MTGSet) => set.id
const setTypeLabel = (setType: string) => getSetTypeMeta(setType).label

export function SetList({
  groupedSets,
  selectedSetIds,
  quantities,
  useCustomQuantity,
  onToggleSet,
  onQuantityChange,
  openGroups,
  onToggleGroup,
  onSelectGroup,
  setIconsMap,
}: SetListProps) {
  return (
    <GroupedChecklist
      groups={groupedSets}
      groupTitle={setTypeLabel}
      getId={setId}
      selectedIds={selectedSetIds}
      openGroups={openGroups}
      onToggleGroup={onToggleGroup}
      onSelectGroup={onSelectGroup}
      renderItem={(set, isSelected) => (
        <SetItem
          set={set}
          isSelected={isSelected}
          quantity={quantities[set.id] || 1}
          showQuantityInput={useCustomQuantity}
          onToggle={onToggleSet}
          onQuantityChange={onQuantityChange}
          iconUri={setIconsMap?.[set.id]}
          iconsLoaded={setIconsMap !== undefined}
        />
      )}
    />
  )
}
