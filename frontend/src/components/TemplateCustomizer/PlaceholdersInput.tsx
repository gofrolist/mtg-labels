import { getTemplate, getDefaultTemplate } from '../../constants/templates'
import type { CustomTemplateDimensions } from '../../types'
import { NumberInput } from '../NumberInput/NumberInput'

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
  const maxPlaceholders =
    useCustomTemplate && customTemplate
      ? customTemplate.columns * customTemplate.rows - 1
      : (getTemplate(templateId) ?? getDefaultTemplate()).labels_per_page - 1

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="placeholders-input"
        className="text-sm text-mtg-text whitespace-nowrap flex items-center gap-1"
      >
        Skip labels:
        <span
          className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-mtg-text-muted/20 text-mtg-text-muted text-xs cursor-help"
          title="Skip labels already used from a previous print. Useful when continuing on a partially used sheet."
        >
          ?
        </span>
      </label>
      <NumberInput
        id="placeholders-input"
        integer
        min={0}
        max={maxPlaceholders}
        value={placeholders}
        onValueChange={onPlaceholdersChange}
        className="w-16 px-2 py-1 border border-mtg-border rounded bg-mtg-card-bg text-mtg-text focus:outline-none focus:ring-2 focus:ring-mtg-accent text-sm"
        aria-label={`Number of labels to skip (0 to ${maxPlaceholders})`}
      />
    </div>
  )
}
