import { memo, type ReactNode } from 'react'
import { NumberInput } from '../NumberInput/NumberInput'
import { MAX_QUANTITY, MIN_QUANTITY } from '../../utils/selection'

interface ChecklistItemProps {
  id: string
  /** The checkbox element's DOM id, which its label points at. */
  inputId: string
  name: string
  /** Drawn before the name, inside the label. */
  icon?: ReactNode
  isSelected: boolean
  quantity: number
  showQuantityInput: boolean
  // Called with the item's id, so the list can pass one stable callback to every
  // item: an inline `() => onToggle(id)` per item would defeat `memo`.
  onToggle: (id: string) => void
  onQuantityChange: (id: string, quantity: number) => void
}

/** A checkbox row with a label and, once ticked, an optional quantity input. */
export const ChecklistItem = memo(function ChecklistItem({
  id,
  inputId,
  name,
  icon,
  isSelected,
  quantity,
  showQuantityInput,
  onToggle,
  onQuantityChange,
}: ChecklistItemProps) {
  return (
    <div className="flex items-center hover:bg-mtg-hover-bg rounded px-1 py-0.5 transition-colors">
      <input
        type="checkbox"
        id={inputId}
        checked={isSelected}
        onChange={() => onToggle(id)}
        className="w-4 h-4 mr-2 accent-mtg-accent rounded focus-visible:ring-2 focus-visible:ring-mtg-accent cursor-pointer flex-shrink-0"
      />
      <label
        className="flex items-center cursor-pointer flex-1 min-w-0"
        htmlFor={inputId}
        title={name}
      >
        {icon}
        <span className="truncate text-base">{name}</span>
      </label>
      {isSelected && showQuantityInput && (
        <NumberInput
          integer
          min={MIN_QUANTITY}
          max={MAX_QUANTITY}
          value={quantity}
          onValueChange={value => onQuantityChange(id, value)}
          className="w-12 ml-auto px-1 py-0.5 text-xs border border-mtg-border rounded bg-mtg-card-bg text-mtg-text flex-shrink-0"
          aria-label={`Quantity for ${name}`}
        />
      )}
    </div>
  )
})
