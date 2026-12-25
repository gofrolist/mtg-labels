import type { MTGSet } from '../../types'
import { GroupedChecklist } from '../GroupedChecklist/GroupedChecklist'
import { getSetTypeMeta } from '../../constants/setTypes'
import { SetItem } from '../SetItem/SetItem'
import { groupSymbols } from '../../utils/groupSymbols'
import { displaySetName, type SetNames } from '../../utils/setNames'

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
  /** The names the user gave sets. */
  setNames: SetNames
  onRenameSet: (set: MTGSet, text: string) => boolean
  onResetSetName: (setId: string) => boolean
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
  setNames,
  onRenameSet,
  onResetSetName,
}: SetListProps) {
  return (
    <GroupedChecklist
      groups={groupedSets}
      groupTitle={setTypeLabel}
      groupSymbols={sets => groupSymbols(sets, setIconsMap)}
      getId={setId}
      selectedIds={selectedSetIds}
      openGroups={openGroups}
      onToggleGroup={onToggleGroup}
      onSelectGroup={onSelectGroup}
      renderItem={(set, isSelected) => (
        <SetItem
          set={set}
          name={displaySetName(set, setNames)}
          isEdited={setNames[set.id] !== undefined}
          onRename={onRenameSet}
          onResetName={onResetSetName}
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
