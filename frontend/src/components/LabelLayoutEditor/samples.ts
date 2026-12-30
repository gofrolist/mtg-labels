/**
 * The labels the editor can preview a layout on: a sample set as each kind of
 * label the app prints, so every showWhen case and fallback can be seen, and the
 * /generate-pdf options that print that same label.
 */
import { GAME } from '@game'
import type { GeneratePDFOptions } from '../../api/client'
import type { LabelItem, LabelValues, LabelViewMode, LayoutSample } from '../../types/labelLayout'
import { iconFromUri, manaIcon, type LabelIcons } from '../../utils/labelIcons'
import { labelFields, manaColor } from '../../utils/layoutEngine/fields'

export type SampleKind = 'set' | 'rarity' | 'letter' | 'typeDivider' | 'types'

const ALL_KINDS: readonly { id: SampleKind; label: string }[] = [
  { id: 'set', label: 'Set' },
  { id: 'rarity', label: 'Rarity divider' },
  { id: 'letter', label: 'Letter divider' },
  { id: 'typeDivider', label: 'Type divider' },
  { id: 'types', label: 'Types tab' },
]

/** The kinds of label the game has. */
export const SAMPLE_KINDS = ALL_KINDS.filter(
  kind => GAME.hasCardTypes || (kind.id !== 'typeDivider' && kind.id !== 'types')
)

const RARITY = GAME.samples.rarity
// Multicolor has the tall mana symbol (54 × 100).
const LETTER = 'A'
const DIVIDER = { color: 'Multicolor', type: 'Creature' }
const CARD_TYPE = { color: 'Blue', type: 'Instant' }

export interface SampleLabel {
  item: LabelItem
  viewMode: LabelViewMode
  values: LabelValues
  icons: LabelIcons
}

function sampleItem(sample: LayoutSample, kind: SampleKind): LabelItem {
  switch (kind) {
    case 'set':
      return sample.item
    case 'rarity':
      return { ...sample.item, rarity: RARITY }
    case 'letter':
      return { ...sample.item, letter: LETTER }
    case 'typeDivider':
      return { ...sample.item, divider_color: DIVIDER.color, divider_type: DIVIDER.type }
    case 'types':
      return { name: CARD_TYPE.type, type: CARD_TYPE.type, color: CARD_TYPE.color }
  }
}

/** The label the canvas shows for `sample` as a `kind` label: its field values and icons. */
export function sampleLabel(sample: LayoutSample, kind: SampleKind): SampleLabel {
  const viewMode: LabelViewMode = kind === 'types' ? 'types' : 'sets'
  const item = sampleItem(sample, kind)
  const icons: LabelIcons = {}
  if (viewMode === 'sets' && sample.iconUri) icons.set_symbol = iconFromUri(sample.iconUri)
  if (item.rarity && sample.rarityIconUri) {
    icons.rarity_symbol = iconFromUri(sample.rarityIconUri)
  }
  const color = manaColor(item, viewMode)
  const mana = color ? manaIcon(color) : undefined
  if (mana) icons.mana_symbol = mana
  return { item, viewMode, values: labelFields(item, viewMode), icons }
}

export type SampleRequest = Pick<
  GeneratePDFOptions,
  'viewMode' | 'setIds' | 'cardTypeIds' | 'letters' | 'dividerTypes' | 'rarities' | 'setNames'
>

/** The /generate-pdf options that print the same label, or null without a set id. */
export function sampleRequest(sample: LayoutSample, kind: SampleKind): SampleRequest | null {
  if (kind === 'types') {
    return { viewMode: 'types', cardTypeIds: [`${CARD_TYPE.color}:${CARD_TYPE.type}`] }
  }
  if (!sample.id) return null
  const { short_name } = sample.item
  const base: SampleRequest = {
    viewMode: 'sets',
    setIds: [sample.id],
    ...(short_name && { setNames: { [sample.id]: short_name } }),
  }
  switch (kind) {
    case 'set':
      return base
    case 'rarity':
      return { ...base, rarities: [RARITY] }
    case 'letter':
      return { ...base, letters: [LETTER] }
    case 'typeDivider':
      return { ...base, dividerTypes: [`${DIVIDER.color}:${DIVIDER.type}`] }
  }
}
