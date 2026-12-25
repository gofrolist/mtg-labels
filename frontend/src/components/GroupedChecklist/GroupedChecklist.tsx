import { useMemo, type ReactNode } from 'react'
import { AccordionGroup } from '../AccordionGroup/AccordionGroup'

interface GroupedChecklistProps<T> {
  /** Group name → the items listed under it, in display order. */
  groups: Record<string, T[]>
  /** A group's heading; its name by default. */
  groupTitle?: (groupName: string) => string
  /** Images for a folded group's heading, from its items. */
  groupSymbols?: (items: T[]) => readonly string[]
  getId: (item: T) => string
  selectedIds: string[]
  openGroups?: Set<string>
  onToggleGroup?: (groupName: string) => void
  onSelectGroup?: (groupName: string, ids: string[]) => void
  renderItem: (item: T, isSelected: boolean) => ReactNode
}

/** Collapsible groups of checkable items, each group with a Select group button. */
export function GroupedChecklist<T>({
  groups,
  groupTitle = name => name,
  groupSymbols,
  getId,
  selectedIds,
  openGroups = new Set(),
  onToggleGroup = () => {},
  onSelectGroup,
  renderItem,
}: GroupedChecklistProps<T>) {
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])

  return (
    <div>
      {Object.entries(groups).map(([groupName, items]) => {
        const ids = items.map(getId)
        return (
          <div key={groupName} id={`accordion-${groupName}`} className="mb-2">
            <AccordionGroup
              id={groupName}
              title={groupTitle(groupName)}
              isOpen={openGroups.has(groupName)}
              onToggle={() => onToggleGroup(groupName)}
              onSelectGroup={onSelectGroup ? () => onSelectGroup(groupName, ids) : undefined}
              count={{ selected: ids.filter(id => selected.has(id)).length, total: ids.length }}
              symbols={groupSymbols?.(items)}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-1">
                {items.map((item, i) => (
                  <div key={ids[i]}>{renderItem(item, selected.has(ids[i]))}</div>
                ))}
              </div>
            </AccordionGroup>
          </div>
        )
      })}
    </div>
  )
}
