import { GAME } from '@game'
import labelFieldData from '../../data/label-fields.json'
import type { Rarity } from '../../types'
import {
  TEXT_FIELD_IDS,
  type LabelItem,
  type LabelViewMode,
  type TextFieldId,
} from '../../types/labelLayout'

const MAX_SET_NAME_LENGTH: number = labelFieldData.maxSetNameLength

/** The backend's `truncate_set_name`: an official name, cut if it is too long for a label. */
export function truncateSetName(name: string): string {
  const chars = Array.from(name)
  if (chars.length > MAX_SET_NAME_LENGTH) {
    return chars.slice(0, MAX_SET_NAME_LENGTH - 3).join('') + '...'
  }
  return name
}

/**
 * Python's `str.title()` for Scryfall's lowercase set types: each run of letters
 * capitalised. A name that already has capitals, such as XY, stays as it is.
 */
function title(text: string): string {
  if (text !== text.toLowerCase()) return text
  return text
    .replace(/_/g, ' ')
    .replace(/\p{L}+/gu, word => word[0].toUpperCase() + word.slice(1).toLowerCase())
}

export function rarityKey(item: LabelItem, viewMode: LabelViewMode): Rarity | null {
  const rarity = viewMode === 'sets' ? item.rarity : null
  return GAME.rarities.find(r => r.id === rarity)?.id ?? null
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
  values.short_name = item.short_name || truncateSetName(name)
  values.code = (item.code || '').toUpperCase()
  values.released = item.released_at || ''
  values.set_type = title(item.set_type || '')
  if (typeof item.card_count === 'number' && Number.isInteger(item.card_count)) {
    values.card_count = String(item.card_count)
  }
  const rarity = rarityKey(item, viewMode)
  if (rarity) {
    const { label, code } = GAME.rarities.find(r => r.id === rarity)!
    values.rarity = label
    values.rarity_code = code
  }
  values.letter = item.letter || ''
  values.divider_color = item.divider_color || ''
  values.divider_type = item.divider_type || ''
  return values
}
