import { labelsPerPage } from '../../utils/templateUtils'
import type { CustomTemplateDimensions } from '../../types'
import { NumberInput } from '../NumberInput/NumberInput'
import { HelpTip } from '../HelpTip'

interface PlaceholdersInputProps {
  templateId: string | null
  placeholders: number
  onPlaceholdersChange: (value: number) => void
  customTemplate?: CustomTemplateDimensions | null
  useCustomTemplate?: boolean
}

export function PlaceholdersInput({
  templateId,
  placeholders,
  onPlaceholdersChange,
  customTemplate,
  useCustomTemplate,
}: PlaceholdersInputProps) {
  // The same cap useSelection applies to the stored value.
  const maxPlaceholders = Math.max(
    0,
    labelsPerPage(templateId, Boolean(useCustomTemplate), customTemplate ?? null) - 1
  )

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="placeholders-input"
        className="text-sm text-mtg-text whitespace-nowrap flex items-center gap-1"
      >
        Skip labels:
        <HelpTip text="Skip labels already used from a previous print. Useful when continuing on a partially used sheet." />
      </label>
      <NumberInput
        id="placeholders-input"
        integer
        min={0}
        max={maxPlaceholders}
        value={placeholders}
        onValueChange={onPlaceholdersChange}
        className="field w-14"
        aria-label={`Number of labels to skip (0 to ${maxPlaceholders})`}
      />
    </div>
  )
}
