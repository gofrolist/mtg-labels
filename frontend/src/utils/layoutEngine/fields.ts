import labelFieldData from '../../data/label-fields.json'
import { RARITIES } from '../../constants/rarities'
import type { Rarity } from '../../types'
import {
  TEXT_FIELD_IDS,
  type LabelItem,
  type LabelViewMode,
  type TextFieldId,
} from '../../types/labelLayout'

const ABBREVIATIONS: Record<string, string> = labelFieldData.abbreviations
const MAX_SET_NAME_LENGTH: number = labelFieldData.maxSetNameLength

/** The backend's `abbreviate_set_name`: the map's short name, else cut to the maximum. */
export function abbreviateSetName(name: string): string {
  if (Object.prototype.hasOwnProperty.call(ABBREVIATIONS, name)) return ABBREVIATIONS[name]
  const chars = Array.from(name)
  if (chars.length > MAX_SET_NAME_LENGTH) {
    return chars.slice(0, MAX_SET_NAME_LENGTH - 3).join('') + '...'
  }
  return name
}

/** Python's `str.title()` for set types: each run of letters capitalised. */
function title(text: string): string {
  return text.replace(/\p{L}+/gu, word => word[0].toUpperCase() + word.slice(1).toLowerCase())
}

export function rarityKey(item: LabelItem, viewMode: LabelViewMode): Rarity | null {
  const rarity = viewMode === 'sets' ? item.rarity : null
  return RARITIES.find(r => r.id === rarity)?.id ?? null
}

export function manaColor(item: LabelItem, viewMode: LabelViewMode): string | null {
  const color = viewMode === 'types' ? item.color : item.divider_color
  return color || null
}

/** Every text field's value for one label (empty when it doesn't apply). */
export function labelFields(item: LabelItem, viewMode: LabelViewMode): Record<TextFieldId, string> {
  const values = Object.fromEntries(TEXT_FIELD_IDS.map(id => [id, ''])) as Record<
    TextFieldId,
    string
  >
  if (viewMode === 'types') {
    values.card_type = item.type || item.name || ''
    values.color = item.color || ''
    return values
  }
  const name = item.name || ''
  values.name = name
  values.short_name = name ? abbreviateSetName(name) : ''
  values.code = (item.code || '').toUpperCase()
  values.released = item.released_at || ''
  values.set_type = title((item.set_type || '').replace(/_/g, ' '))
  if (typeof item.card_count === 'number' && Number.isInteger(item.card_count)) {
    values.card_count = String(item.card_count)
  }
  const rarity = rarityKey(item, viewMode)
  if (rarity) {
    const label = RARITIES.find(r => r.id === rarity)!.label
    values.rarity = label
    values.rarity_code = label[0]
  }
  values.letter = item.letter || ''
  values.divider_color = item.divider_color || ''
  values.divider_type = item.divider_type || ''
  return values
}
