import { describe, expect, it } from 'vitest'
import { labelFields, manaColor, rarityKey, truncateSetName } from '../fields'

const set = {
  name: 'Duskmourn: House of Horror',
  code: 'dsk',
  released_at: '2024-09-27',
  set_type: 'draft_innovation',
  card_count: 286,
}

describe('labelFields', () => {
  it('fills a set label like the backend', () => {
    expect(labelFields(set, 'sets')).toEqual({
      name: 'Duskmourn: House of Horror',
      short_name: 'Duskmourn: House of Horror',
      code: 'DSK',
      released: '2024-09-27',
      set_type: 'Draft Innovation',
      card_count: '286',
      rarity: '',
      rarity_code: '',
      letter: '',
      divider_color: '',
      divider_type: '',
      card_type: '',
      color: '',
    })
  })

  it('fills rarity dividers', () => {
    const values = labelFields({ ...set, rarity: 'mythic' }, 'sets')
    expect([values.rarity, values.rarity_code]).toEqual(['Mythic', 'M'])
  })

  it('fills only the type fields on the Types tab', () => {
    const values = labelFields({ type: 'Creature', color: 'White' }, 'types')
    expect(values.card_type).toBe('Creature')
    expect(values.color).toBe('White')
    expect(values.name).toBe('')
  })
})

describe('set type titles', () => {
  it('capitalises after any non-letter like Python title()', () => {
    expect(labelFields({ set_type: 'box2go' }, 'sets').set_type).toBe('Box2Go')
  })
})

describe('short_name', () => {
  it('is the name given to the set, uncut', () => {
    const short_name = 'My very own and rather long name for this set'
    const values = labelFields({ ...set, short_name }, 'sets')
    expect(values.short_name).toBe(short_name)
    expect(values.name).toBe('Duskmourn: House of Horror')
  })

  it('is the official name cut to fit otherwise', () => {
    expect(truncateSetName('The Extremely Long Fictional Set Name Of Testing')).toBe(
      'The Extremely Long Fictional ...'
    )
  })
})

describe('rarityKey and manaColor', () => {
  it('reads the rarity on the sets view only', () => {
    expect(rarityKey({ rarity: 'rare' }, 'sets')).toBe('rare')
    expect(rarityKey({ rarity: 'rare' }, 'types')).toBeNull()
    expect(rarityKey({ rarity: 'shiny' }, 'sets')).toBeNull()
  })

  it('takes the colour or divider colour', () => {
    expect(manaColor({ color: 'Blue' }, 'types')).toBe('Blue')
    expect(manaColor({ divider_color: 'Red' }, 'sets')).toBe('Red')
    expect(manaColor({}, 'sets')).toBeNull()
  })
})
