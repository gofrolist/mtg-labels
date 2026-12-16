import { useMemo } from 'react'
import { GroupedChecklist } from '../GroupedChecklist/GroupedChecklist'
import { ChecklistItem } from '../GroupedChecklist/ChecklistItem'
import { dividerTypeId } from '../../utils/dividerTypes'

interface TypeListProps {
  groupedTypes: Record<string, string[]> // color -> types
  selectedTypeIds: string[] // "color:type" format
  quantities: Record<string, number>
  useCustomQuantity: boolean
  onToggleType: (typeId: string) => void
  onQuantityChange: (typeId: string, quantity: number) => void
  openGroups?: Set<string>
  onToggleGroup?: (groupName: string) => void
  onSelectGroup?: (groupName: string, typeIds: string[]) => void
}

interface TypeEntry {
  id: string
  name: string
}

const typeId = (type: TypeEntry) => type.id

export function TypeList({
  groupedTypes,
  selectedTypeIds,
  quantities,
  useCustomQuantity,
  onToggleType,
  onQuantityChange,
  openGroups,
  onToggleGroup,
  onSelectGroup,
}: TypeListProps) {
  // color -> its types, each with its "color:type" id
  const groups = useMemo(() => {
    const result: Record<string, TypeEntry[]> = {}
    for (const [color, types] of Object.entries(groupedTypes)) {
      result[color] = types.map(type => ({ id: dividerTypeId(color, type), name: type }))
    }
    return result
  }, [groupedTypes])

  return (
    <GroupedChecklist
      groups={groups}
      getId={typeId}
      selectedIds={selectedTypeIds}
      openGroups={openGroups}
      onToggleGroup={onToggleGroup}
      onSelectGroup={onSelectGroup}
      renderItem={(type, isSelected) => (
        <ChecklistItem
          id={type.id}
          inputId={`type-${type.id}`}
          name={type.name}
          isSelected={isSelected}
          quantity={quantities[type.id] || 1}
          showQuantityInput={useCustomQuantity}
          onToggle={onToggleType}
          onQuantityChange={onQuantityChange}
        />
      )}
    />
  )
}
