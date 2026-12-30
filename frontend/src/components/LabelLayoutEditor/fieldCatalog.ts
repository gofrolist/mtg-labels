/** What the editor calls each field, font and overflow mode, and how new blocks start. */
import { GAME } from '@game'
import type { Block, FieldId, FontId, IconFieldId, Overflow } from '../../types/labelLayout'
import { isIconField, isTextField } from '../../utils/layoutEngine/template'
import { frameAt, type Point, type Size } from './geometry'
import { guessPins } from '../../utils/layoutEngine/pins'

export const FREE_TEXT = 'free_text' as const
export type PaletteFieldId = FieldId | typeof FREE_TEXT

export const FIELD_LABELS: Record<FieldId, string> = {
  name: 'Official set name',
  short_name: 'Set name',
  code: 'Set code',
  released: 'Release date',
  set_type: GAME.wording.setType,
  card_count: 'Card count',
  rarity: 'Rarity',
  rarity_code: GAME.wording.rarityCode,
  letter: 'Divider letter',
  divider_color: 'Divider color',
  divider_type: 'Divider type',
  card_type: 'Card type',
  color: 'Color',
  set_symbol: 'Set symbol',
  mana_symbol: 'Mana symbol',
  rarity_symbol: 'Rarity symbol',
}

/** The fields only labels with a card type have. */
const CARD_TYPE_FIELDS: ReadonlySet<PaletteFieldId> = new Set([
  'divider_color',
  'divider_type',
  'card_type',
  'color',
  'mana_symbol',
])

const isOffered = (id: PaletteFieldId) =>
  id === 'rarity_symbol' ? GAME.hasRaritySymbols : GAME.hasCardTypes || !CARD_TYPE_FIELDS.has(id)

const ALL_GROUPS: readonly { title: string; fields: readonly PaletteFieldId[] }[] = [
  { title: 'Set', fields: ['name', 'short_name', 'code', 'released', 'set_type', 'card_count'] },
  {
    title: 'Divider',
    fields: ['rarity', 'rarity_code', 'letter', 'divider_color', 'divider_type'],
  },
  { title: 'Card type', fields: ['card_type', 'color'] },
  { title: 'Icon', fields: ['set_symbol', 'mana_symbol', 'rarity_symbol'] },
  { title: 'Other', fields: [FREE_TEXT] },
]

/** The fields the editor offers: those the game's labels can have. */
export const PALETTE_GROUPS = ALL_GROUPS.map(group => ({
  ...group,
  fields: group.fields.filter(isOffered),
})).filter(group => group.fields.length > 0)

/**
 * The choices of a field menu, out of `ids`. A field the game's labels never have is
 * listed only while it is `current`: Classic has some, and so does a copy of it.
 */
export function fieldOptions<T extends FieldId>(ids: readonly T[], current: T) {
  return ids
    .filter(id => isOffered(id) || id === current)
    .map(value => ({ value, label: FIELD_LABELS[value] }))
}

export function paletteLabel(id: PaletteFieldId): string {
  return id === FREE_TEXT ? 'Free text' : FIELD_LABELS[id]
}

export function isPaletteField(value: string): value is PaletteFieldId {
  return value === FREE_TEXT || isTextField(value) || isIconField(value)
}

const isIcon = (id: PaletteFieldId): id is IconFieldId => id !== FREE_TEXT && isIconField(id)

/** The token a field inserts into a template; icons and free text have none. */
export function fieldToken(field: PaletteFieldId): string | null {
  return field === FREE_TEXT || isIcon(field) ? null : `{${field}}`
}

export const FONT_LABELS: Record<FontId, string> = {
  EBGaramondBold: 'EB Garamond Bold',
  EBGaramondRegular: 'EB Garamond',
  EBGaramondItalic: 'EB Garamond Italic',
  SourceSansProRegular: 'Source Sans Pro',
  SourceSans3Bold: 'Source Sans 3 Bold',
  CinzelBold: 'Cinzel Bold',
  OswaldRegular: 'Oswald',
  LibreBaskervilleRegular: 'Libre Baskerville',
  InterRegular: 'Inter',
  JetBrainsMonoRegular: 'JetBrains Mono',
}

export const OVERFLOW_LABELS: Record<Overflow, string> = {
  shrink: 'Shrink to fit',
  fit: 'Fill the box',
  truncate: 'Cut off with ...',
  wrap: 'Wrap onto lines',
  hide: 'Hide if too long',
}

/** A new block's size, as fractions of the label. */
export const NEW_TEXT_SIZE = { w: 0.5, h: 0.25 }
export const NEW_ICON_SIZE = { w: 0.2, h: 0.4 }

/**
 * A new block for `field`, centred on `at` (points on `label`), pinned to the edges it sits
 * near (see guessPins).
 */
export function newBlock(field: PaletteFieldId, at: Point, id: string, label: Size): Block {
  const sized = (size: { w: number; h: number }) => {
    const frame = frameAt(at, size.w * label.width, size.h * label.height, label)
    return { ...frame, ...guessPins(frame, label.width, label.height) }
  }
  const common = { id, showWhen: [], locked: false }
  if (isIcon(field)) {
    return {
      ...common,
      ...sized(NEW_ICON_SIZE),
      type: 'icon',
      source: field,
      align: 'center',
      valign: 'middle',
    }
  }
  return {
    ...common,
    ...sized(NEW_TEXT_SIZE),
    type: 'text',
    align: 'left',
    valign: 'top',
    text: field === FREE_TEXT ? 'Text' : `{${field}}`,
    fallbacks: [],
    font: 'SourceSansProRegular',
    size: 10,
    minSize: 6,
    uppercase: false,
    overflow: 'shrink',
    lineHeight: 1.2,
    avoid: true,
  }
}
