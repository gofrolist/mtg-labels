import type { MTGSet } from '../types'
import type { LayoutSample } from '../types/labelLayout'

export interface RarityOption {
  id: string
  label: string
  /** The short form layouts print as `{rarity_code}`. */
  code: string
  /**
   * The color the PDF tints the set symbol on this rarity's labels. None in a game whose
   * rarities have symbols of their own (`hasRaritySymbols`).
   */
  color?: string
}

export interface SetTypeMeta {
  key: string
  label: string
  description: string
}

/**
 * What differs between the card games the app can be built for. A build holds one game:
 * `@game` is the `index.ts` of `src/games/<VITE_GAME>/` (see vite.config.ts).
 */
export interface GameProfile {
  siteName: string
  /** The name the downloaded PDF is saved under. */
  pdfFileName: string
  /**
   * Whether the game's cards are sorted by color and type. Without it there is no Types
   * tab, type divider or mana symbol.
   */
  hasCardTypes: boolean
  /** Whether a rarity has a symbol of its own, which its labels print. */
  hasRaritySymbols: boolean
  /** The rarities the Matrix tab can split a set into, in the order they print. */
  rarities: readonly RarityOption[]
  /** The set types the filter panel offers. One that isn't here shows as its raw key. */
  setTypes: readonly SetTypeMeta[]
  /** The set filters until the user changes them. */
  filterDefaults: {
    setTypes: readonly string[]
    ignoredSetCodes: readonly string[]
    minimumSetSize: number
  }
  /** The names sets have until the user renames them, by their official name. */
  setNames: ReadonlyMap<string, string>
  /** A rule for the sets `setNames` doesn't list: their name, or null for the official one. */
  shortSetName: (set: MTGSet) => string | null
  /** What the game calls a set's type, and how a rarity's code is described. */
  wording: { setType: string; setTypes: string; rarityCode: string }
  /** What a PayPal donation is for. */
  donationItem: string
  samples: {
    /** The label previewed when the app has no sets yet: a long name shows the fitting rules. */
    layout: LayoutSample
    /** The label the Matrix tab previews while no set is selected. */
    matrix: { name: string; code: string; released: string }
    /** The rarity the layout editor previews. */
    rarity: string
  }
}
