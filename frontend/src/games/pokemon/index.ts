import type { GameProfile } from '../types'
import { RARITIES } from './rarities'
import { KNOWN_SERIES } from './series'
import './theme.css'

export const GAME: GameProfile = {
  siteName: 'Poke Labels',
  pdfFileName: 'poke_labels.pdf',
  hasCardTypes: false,
  hasRaritySymbols: true,
  rarities: RARITIES,
  setTypes: KNOWN_SERIES,
  // Everything: many sets people sort by, such as trainer kits, have few cards.
  filterDefaults: {
    setTypes: KNOWN_SERIES.map(s => s.key),
    ignoredSetCodes: [],
    minimumSetSize: 0,
  },
  setNames: new Map(),
  shortSetName: () => null,
  wording: { setType: 'Series', setTypes: 'Series', rarityCode: 'Rarity code' },
  donationItem: 'for buying more Pokémon cards :)',
  samples: {
    layout: {
      item: {
        name: 'Celebrations: Classic Collection',
        code: 'CEL',
        released_at: '2021-10-08',
        set_type: 'Sword & Shield',
      },
    },
    matrix: { name: 'Obsidian Flames', code: 'OBF', released: 'August 2023' },
    // The longest name, so the preview shows how a layout fits it.
    rarity: 'special-illustration-rare',
  },
}
