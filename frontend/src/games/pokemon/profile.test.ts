import { describe, expect, it } from 'vitest'
import { GAME } from '@game'
import { applyFilters, isSetFilterModified } from '../../utils/filtering'
import { FIELD_LABELS, PALETTE_GROUPS } from '../../components/LabelLayoutEditor/fieldCatalog'
import { sampleLabel } from '../../components/LabelLayoutEditor/samples'
import { labelFields } from '../../utils/layoutEngine/fields'
import { classicLayout } from '../../utils/layoutEngine/classic'
import { LABEL_TEMPLATES } from '../../constants/templates'

const DEFAULTS = {
  activeSetTypes: [...GAME.filterDefaults.setTypes],
  ignoredSetCodes: [...GAME.filterDefaults.ignoredSetCodes],
  minimumSetSize: GAME.filterDefaults.minimumSetSize,
}

describe('the Pokémon profile', () => {
  it('shows every set by default, however few cards it has', () => {
    const sets = GAME.setTypes.map(({ key }) => ({
      id: key,
      name: key,
      code: key,
      set_type: key,
      card_count: 1,
      released_at: '2024-01-01',
    }))
    expect(applyFilters(sets, DEFAULTS)).toEqual(sets)
    expect(isSetFilterModified(DEFAULTS)).toBe(false)
  })

  it('has a rarity for its sample label', () => {
    expect(GAME.rarities.map(r => r.id)).toContain(GAME.samples.rarity)
  })

  it('prints a series name as it is written', () => {
    expect(labelFields({ name: 'A', set_type: 'XY' }, 'sets').set_type).toBe('XY')
  })

  it('offers the rarity symbol in the layout editor, and calls set types series', () => {
    expect(PALETTE_GROUPS.find(g => g.title === 'Icon')!.fields).toEqual([
      'set_symbol',
      'rarity_symbol',
    ])
    expect(FIELD_LABELS.set_type).toBe('Series')
  })

  it("draws a rarity's symbol on its label only", () => {
    const sample = { ...GAME.samples.layout, rarityIconUri: '/r.svg' }
    expect(sampleLabel(sample, 'rarity').icons.rarity_symbol?.uri).toBe('/r.svg')
    expect(sampleLabel(sample, 'set').icons.rarity_symbol).toBeUndefined()
    const { blocks } = classicLayout(LABEL_TEMPLATES.avery5160)
    expect(blocks.map(b => b.id)).toContain('rarity-symbol')
    expect(blocks.map(b => b.id)).not.toContain('mana-symbol')
  })
})
