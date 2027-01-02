/**
 * Label layouts: what is printed on each label, as blocks placed on it.
 * Mirrors the backend model (backend/src/label_layouts/model.py); JSON keys are
 * camelCase on both sides. Geometry is in points on the label the layout was drawn on
 * (`width` × `height`); each block's pins say how it follows a label of another size
 * (`resolveBox` in utils/layoutEngine/pins.ts). Font sizes are in points.
 */

export const FONT_IDS = [
  'EBGaramondBold',
  'EBGaramondRegular',
  'EBGaramondItalic',
  'SourceSansProRegular',
  'SourceSans3Bold',
  'CinzelBold',
  'OswaldRegular',
  'LibreBaskervilleRegular',
  'InterRegular',
  'JetBrainsMonoRegular',
] as const
export type FontId = (typeof FONT_IDS)[number]

export const TEXT_FIELD_IDS = [
  'name',
  'short_name',
  'code',
  'released',
  'set_type',
  'card_count',
  'rarity',
  'rarity_code',
  'letter',
  'divider_color',
  'divider_type',
  'card_type',
  'color',
] as const
export type TextFieldId = (typeof TEXT_FIELD_IDS)[number]

export const ICON_FIELD_IDS = ['set_symbol', 'mana_symbol', 'rarity_symbol'] as const
export type IconFieldId = (typeof ICON_FIELD_IDS)[number]

export type FieldId = TextFieldId | IconFieldId

/**
 * The id of the built-in layout, Classic (built per template, never stored). As a selection it
 * means "no saved layout": card sheets then print Card divider instead (see builtInLayout).
 */
export const CLASSIC_ID = 'classic'
export const CARD_DIVIDER_ID = 'card-divider'

export const ALIGNS = ['left', 'center', 'right'] as const
export type Align = (typeof ALIGNS)[number]
export const VALIGNS = ['top', 'middle', 'bottom'] as const
export type Valign = (typeof VALIGNS)[number]
/** Which edges a block keeps its distance from on a label of another size ("stretch": both). */
export const PINS_X = ['left', 'center', 'right', 'stretch'] as const
export type PinX = (typeof PINS_X)[number]
export const PINS_Y = ['top', 'middle', 'bottom', 'stretch'] as const
export type PinY = (typeof PINS_Y)[number]
export const OVERFLOWS = ['shrink', 'fit', 'truncate', 'wrap', 'hide'] as const
export type Overflow = (typeof OVERFLOWS)[number]

export interface Condition {
  field: FieldId
  present: boolean
}

interface BlockBase {
  id: string
  x: number
  y: number
  w: number
  h: number
  pinX: PinX
  pinY: PinY
  align: Align
  valign: Valign
  showWhen: Condition[]
  locked: boolean
}

export interface TextBlock extends BlockBase {
  type: 'text'
  text: string
  fallbacks: string[]
  font: FontId
  size: number
  minSize: number
  uppercase: boolean
  overflow: Overflow
  lineHeight: number
  avoid: boolean
}

export interface IconBlock extends BlockBase {
  type: 'icon'
  source: IconFieldId
}

export type Block = TextBlock | IconBlock

export interface LabelLayout {
  version: 2
  id: string
  name: string
  /** The label the blocks were drawn on (points). */
  width: number
  height: number
  /** That template's inner margins: blocks pinned to an edge follow another template's. */
  marginX: number
  marginY: number
  gap: number
  blocks: Block[]
}

/** A template's inner [x, y] margins (points). */
export type Margins = readonly [number, number]

/** The template measurements a layout is planned against (points). */
export interface LabelGeometry {
  label_width: number
  label_height: number
  label_margin_x: number
  label_margin_y: number
  /** A card sheet: its built-in layout is Card divider. */
  card_dividers?: boolean
}

/** A line of text: label-local points, origin top-left, y down; `baseline` is its y. */
export interface TextOp {
  kind: 'text'
  blockId: string
  font: FontId
  size: number
  text: string
  x: number
  baseline: number
}

/** An icon drawn at (x, y) top-left, w × h after scaling by `scale`. */
export interface IconOp {
  kind: 'icon'
  blockId: string
  source: IconFieldId
  x: number
  y: number
  w: number
  h: number
  scale: number
}

export type DrawOp = TextOp | IconOp

/** Text field values for one label; a missing field is empty. */
export type LabelValues = Partial<Record<TextFieldId, string>>

/** Intrinsic [width, height] of each icon that will print (missing: no icon). */
export type IconSizes = Partial<Record<IconFieldId, readonly [number, number]>>

export type LabelViewMode = 'sets' | 'types'

/** One label's data, as the backend's PDF generator receives it. */
export interface LabelItem {
  name?: string | null
  /** The name to print instead of `name`: the set's default or edited name. */
  short_name?: string | null
  code?: string | null
  released_at?: string | null
  set_type?: string | null
  card_count?: number | null
  rarity?: string | null
  letter?: string | null
  divider_color?: string | null
  divider_type?: string | null
  type?: string | null
  color?: string | null
}

/**
 * A set the layout preview and editor can show. `id` is Scryfall's set id: without
 * it the real PDF can't be requested (the built-in sample has none).
 */
export interface LayoutSample {
  id?: string
  item: LabelItem
  iconUri?: string
  /** The symbol of the rarity previewed, in a game whose rarities have them. */
  rarityIconUri?: string
}
