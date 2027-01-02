/**
 * Card divider: the built-in label of the card-sized sheets, which a trading card's sleeve,
 * binder pocket or box holds. The name is in the strip at the top, which shows when the cards
 * stand in a box; below it is one big picture: the letter, rarity or color the card divides by,
 * else the set's symbol.
 *
 * Only the frontend has it: the PDF request carries it like a saved layout.
 */
import {
  CARD_DIVIDER_ID,
  type Block,
  type Condition,
  type FieldId,
  type IconBlock,
  type LabelGeometry,
  type LabelLayout,
  type TextBlock,
} from '../../types/labelLayout'

/** Clear of the card's edge all round: room for a slightly crooked cut. */
const INSET = 12
const SYMBOL_SIZE = 34
const GAP = 6
const SUBTITLE_SIZE = 11
const SUBTITLE_HEIGHT = 14
const TITLE_SIZE = 16
const TITLE_TOP = 25
/** Four lines of the title. */
const TITLE_HEIGHT = 72
const PICTURE_TOP = 98
const COUNT_HEIGHT = 14
/** The narrowest label, and the smallest picture, it is worth printing on. */
const MIN_WIDTH = 140
const MIN_PICTURE = 60
const MAX_PICTURE = 96

const present = (field: FieldId): Condition => ({ field, present: true })
const absent = (field: FieldId): Condition => ({ field, present: false })

/** The layout for this template's label, or null unless it is a card sheet with room for it. */
export function cardDividerLayout(geometry: LabelGeometry): LabelLayout | null {
  if (!geometry.card_dividers) return null
  const { label_width: width, label_height: height } = geometry
  const innerWidth = width - 2 * INSET
  const countTop = height - INSET - COUNT_HEIGHT
  const pictureRoom = countTop - PICTURE_TOP - GAP
  const pictureSize = Math.min(innerWidth, pictureRoom, MAX_PICTURE)
  if (!(width >= MIN_WIDTH && pictureSize >= MIN_PICTURE)) return null

  const text = (b: Partial<TextBlock> & Pick<TextBlock, 'id' | 'text' | 'y' | 'h'>): TextBlock => ({
    type: 'text',
    x: INSET,
    w: innerWidth,
    pinX: 'stretch',
    pinY: 'top',
    align: 'left',
    valign: 'top',
    showWhen: [],
    locked: false,
    fallbacks: [],
    font: 'SourceSansProRegular',
    size: SUBTITLE_SIZE,
    minSize: 4,
    uppercase: false,
    overflow: 'shrink',
    lineHeight: 1.2,
    // The blocks are laid out clear of each other already.
    avoid: false,
    ...b,
  })
  const title = (id: string, template: string, w: number) =>
    text({
      id,
      text: template,
      y: TITLE_TOP,
      w,
      h: TITLE_HEIGHT,
      font: 'EBGaramondBold',
      size: TITLE_SIZE,
      overflow: 'wrap',
      lineHeight: 1.05,
    })
  const subtitle = (id: string, template: string, w: number, more: Partial<TextBlock> = {}) =>
    text({ id, text: template, y: INSET - 2, w, h: SUBTITLE_HEIGHT, ...more })

  const picture = {
    x: (width - pictureSize) / 2,
    y: PICTURE_TOP + (pictureRoom - pictureSize) / 2,
    w: pictureSize,
    h: pictureSize,
    pinX: 'center',
    pinY: 'middle',
    align: 'center',
    valign: 'middle',
  } as const
  const icon = (b: Omit<IconBlock, 'type' | 'locked'>): IconBlock => ({
    type: 'icon',
    locked: false,
    ...b,
  })

  const besideSymbol = innerWidth - SYMBOL_SIZE - GAP
  const blocks: Block[] = [
    subtitle('subtitle', '{code} - {released:MMMM yyyy}', besideSymbol, {
      fallbacks: ['{code} - {released:MMM yyyy}'],
      showWhen: [absent('rarity'), absent('divider_type')],
    }),
    subtitle('subtitle-rarity', '{code} - {rarity}', besideSymbol, {
      showWhen: [present('rarity'), absent('divider_type')],
    }),
    subtitle('subtitle-divider', '{divider_color} - {divider_type}', besideSymbol),
    subtitle('subtitle-type', '{color}', innerWidth),
    title('title', '{short_name}', besideSymbol),
    title('title-type', '{card_type}', innerWidth),
    icon({
      id: 'set-symbol',
      source: 'set_symbol',
      x: width - INSET - SYMBOL_SIZE,
      y: INSET,
      w: SYMBOL_SIZE,
      h: SYMBOL_SIZE,
      pinX: 'right',
      pinY: 'top',
      align: 'center',
      valign: 'middle',
      showWhen: [],
    }),
    icon({
      id: 'picture-set',
      source: 'set_symbol',
      ...picture,
      showWhen: [absent('letter'), absent('rarity_symbol'), absent('mana_symbol')],
    }),
    icon({
      id: 'picture-rarity',
      source: 'rarity_symbol',
      ...picture,
      // A card that divides by color too shows the color.
      showWhen: [absent('letter'), absent('mana_symbol')],
    }),
    icon({
      id: 'picture-color',
      source: 'mana_symbol',
      ...picture,
      showWhen: [absent('letter')],
    }),
    text({
      id: 'letter',
      text: '{letter}',
      ...picture,
      font: 'EBGaramondBold',
      size: 72,
    }),
    // The whole set's count, so only on a card for the whole set.
    text({
      id: 'card-count',
      text: 'Cards: {card_count}',
      y: countTop,
      h: COUNT_HEIGHT,
      size: 10,
      pinY: 'bottom',
      align: 'center',
      valign: 'bottom',
      showWhen: [absent('letter'), absent('rarity'), absent('divider_type')],
    }),
  ]
  return {
    version: 2,
    id: CARD_DIVIDER_ID,
    name: 'Card divider',
    width,
    height,
    marginX: geometry.label_margin_x,
    marginY: geometry.label_margin_y,
    gap: 5,
    blocks,
  }
}
