import type { IconFieldId, IconSizes } from '../types/labelLayout'

/** An icon a label can draw: where to load it and its intrinsic size (any unit). */
export interface LabelIcon {
  uri: string
  width: number
  height: number
}

export type LabelIcons = Partial<Record<IconFieldId, LabelIcon>>

const NUMBER = String.raw`-?[\d.]+(?:e-?\d+)?`

/** An SVG's intrinsic size: its viewBox's, else its width and height attributes. */
export function svgIntrinsicSize(svg: string): [number, number] | null {
  const viewBox = new RegExp(
    String.raw`viewBox\s*=\s*["']\s*${NUMBER}[\s,]+${NUMBER}[\s,]+(${NUMBER})[\s,]+(${NUMBER})\s*["']`
  ).exec(svg)
  const size = viewBox
    ? [Number(viewBox[1]), Number(viewBox[2])]
    : [/\swidth\s*=\s*["']([\d.]+)/, /\sheight\s*=\s*["']([\d.]+)/].map(re =>
        Number(re.exec(svg)?.[1])
      )
  return size[0] > 0 && size[1] > 0 ? [size[0], size[1]] : null
}

/** A set icon from its URI: a `data:` SVG is sized from its markup; anything else is square. */
export function iconFromUri(uri: string): LabelIcon {
  const prefix = 'data:image/svg+xml,'
  const size = uri.startsWith(prefix)
    ? svgIntrinsicSize(decodeURIComponent(uri.slice(prefix.length)))
    : null
  return { uri, width: size?.[0] ?? 1, height: size?.[1] ?? 1 }
}

// The backend's cached Scryfall symbols (backend/static/images), bundled by
// `bun run layout:sync`; sizes are their viewBoxes.
const MANA: Record<string, [string, number, number]> = {
  White: ['mana_white_W.svg', 100, 100],
  Blue: ['mana_blue_U.svg', 100, 100],
  Black: ['mana_black_B.svg', 100, 100],
  Red: ['mana_red_R.svg', 100, 100],
  Green: ['mana_green_G.svg', 100, 100],
  Multicolor: ['mana_multicolor_PW.svg', 54, 100],
  Colorless: ['mana_colorless_C.svg', 100, 100],
}

export function manaIcon(color: string): LabelIcon | undefined {
  const entry = Object.prototype.hasOwnProperty.call(MANA, color) ? MANA[color] : undefined
  return entry && { uri: `/mana/${entry[0]}`, width: entry[1], height: entry[2] }
}

/** The intrinsic size of each icon that will print, as the planner takes them. */
export function iconSizes(icons: LabelIcons | undefined): IconSizes {
  const sizes: IconSizes = {}
  for (const [source, icon] of Object.entries(icons ?? {})) {
    if (icon) sizes[source as IconFieldId] = [icon.width, icon.height]
  }
  return sizes
}
