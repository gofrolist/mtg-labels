import { memo, type ReactNode } from 'react'
import { NumberInput } from '../NumberInput/NumberInput'
import { MAX_QUANTITY, MIN_QUANTITY } from '../../utils/selection'
import { CheckRow } from './CheckRow'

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
    <CheckRow
      inputId={inputId}
      name={name}
      icon={icon}
      checked={isSelected}
      onChange={() => onToggle(id)}
    >
      {isSelected && showQuantityInput && (
        <NumberInput
          integer
          min={MIN_QUANTITY}
          max={MAX_QUANTITY}
          value={quantity}
          onValueChange={value => onQuantityChange(id, value)}
          className="field ml-auto h-auto w-12 shrink-0 rounded px-1 py-0.5 text-xs"
          aria-label={`Quantity for ${name}`}
        />
      )}
    </CheckRow>
  )
})
