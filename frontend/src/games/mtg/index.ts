import type { GameProfile } from '../types'
import { RARITIES } from './rarities'
import { BUILT_IN_SET_NAMES } from './setNames'
import { KNOWN_SET_TYPES } from './setTypes'

const COMMANDER_SUFFIX = ' Commander'

export const GAME: GameProfile = {
  siteName: 'MTG Labels',
  pdfFileName: 'mtg_labels.pdf',
  hasCardTypes: true,
  hasRaritySymbols: false,
  rarities: RARITIES,
  setTypes: KNOWN_SET_TYPES,
  filterDefaults: {
    setTypes: [
      'core',
      'expansion',
      'masters',
      'eternal',
      'masterpiece',
      'from_the_vault',
      'premium_deck',
      'duel_deck',
      'draft_innovation',
      'commander',
      'planechase',
      'funny',
      'starter',
      'box',
      'minigame',
    ],
    ignoredSetCodes: [
      'cmb1',
      'amh1',
      'cmb2',
      'fbb',
      'sum',
      '4bb',
      'bchr',
      'rin',
      'ren',
      'rqs',
      'itp',
      'sir',
      'sis',
      'cst',
    ],
    minimumSetSize: 10,
  },
  setNames: BUILT_IN_SET_NAMES,
  shortSetName: set =>
    set.set_type === 'commander' && set.name.endsWith(COMMANDER_SUFFIX)
      ? `CMDR ${set.name.slice(0, -COMMANDER_SUFFIX.length)}`
      : null,
  wording: { setType: 'Set type', setTypes: 'Set Types', rarityCode: 'Rarity letter' },
  donationItem: 'for buying more MTG cards :)',
  samples: {
    layout: {
      item: {
        name: 'Duskmourn: House of Horror',
        code: 'dsk',
        released_at: '2024-09-27',
        set_type: 'expansion',
      },
    },
    matrix: { name: 'Secrets of Strixhaven', code: 'STX', released: 'April 2021' },
    // Mythic tints the set icon.
    rarity: 'mythic',
  },
}
