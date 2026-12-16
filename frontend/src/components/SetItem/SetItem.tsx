import { memo } from 'react'
import type { MTGSet } from '../../types'
import { ChecklistItem } from '../GroupedChecklist/ChecklistItem'

interface SetItemProps {
  set: MTGSet
  isSelected: boolean
  quantity: number
  showQuantityInput: boolean
  onToggle: (setId: string) => void
  onQuantityChange: (setId: string, quantity: number) => void
  /** The set symbol as a `data:` URI (see useSetIcons). */
  iconUri?: string
  iconsLoaded?: boolean
}

/** A set's checkbox row, with the set symbol beside its name. */
export const SetItem = memo(function SetItem({ set, iconUri, iconsLoaded, ...rest }: SetItemProps) {
  const iconSrc =
    iconUri ??
    (iconsLoaded
      ? set.icon_svg_uri // icons loaded but this set wasn't cached — use fallback
      : undefined) // still loading — don't trigger Scryfall requests

  return (
    <ChecklistItem
      id={set.id}
      inputId={`set-${set.id}`}
      name={set.name}
      icon={
        iconSrc && (
          <img
            src={iconSrc}
            alt=""
            width={20}
            height={20}
            loading="lazy"
            className="set-icon w-5 h-5 mr-1 flex-shrink-0"
          />
        )
      }
      {...rest}
    />
  )
})
