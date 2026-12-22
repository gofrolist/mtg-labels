import { describe, expect, it } from 'vitest'
import { SAMPLE_KINDS, sampleLabel, sampleRequest } from './samples'
import type { LayoutSample } from '../../types/labelLayout'

const set: LayoutSample = {
  id: 'set-uuid',
  item: {
    name: 'Duskmourn: House of Horror',
    code: 'dsk',
    released_at: '2024-09-27',
    set_type: 'expansion',
  },
  iconUri: 'data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%2030%2020%22%3E%3C%2Fsvg%3E',
}

describe('sampleLabel', () => {
  it('lists every kind once', () => {
    expect(SAMPLE_KINDS.map(k => k.id)).toEqual(['set', 'rarity', 'letter', 'typeDivider', 'types'])
  })

  it('shows a set label with its icon', () => {
    const label = sampleLabel(set, 'set')
    expect(label.viewMode).toBe('sets')
    expect(label.values).toMatchObject({
      name: 'Duskmourn: House of Horror',
      code: 'DSK',
      rarity: '',
    })
    expect(label.icons.set_symbol).toMatchObject({ width: 30, height: 20 })
    expect(label.icons.mana_symbol).toBeUndefined()
  })

  it('adds the divider each kind prints', () => {
    expect(sampleLabel(set, 'rarity').values).toMatchObject({ rarity: 'Mythic', rarity_code: 'M' })
    expect(sampleLabel(set, 'letter').values.letter).toBe('A')
    const typeDivider = sampleLabel(set, 'typeDivider')
    expect(typeDivider.values).toMatchObject({
      divider_color: 'Multicolor',
      divider_type: 'Creature',
    })
    expect(typeDivider.icons.mana_symbol).toEqual({
      uri: '/mana/mana_multicolor_PW.svg',
      width: 54,
      height: 100,
    })
    expect(typeDivider.icons.set_symbol).toBeDefined()
  })

  it('shows a Types tab label without the set', () => {
    const label = sampleLabel(set, 'types')
    expect(label.viewMode).toBe('types')
    expect(label.values).toMatchObject({ card_type: 'Instant', color: 'Blue', name: '' })
    expect(label.icons.set_symbol).toBeUndefined()
    expect(label.icons.mana_symbol?.uri).toBe('/mana/mana_blue_U.svg')
  })

  it('has no set icon when the set has none', () => {
    expect(sampleLabel({ item: set.item }, 'set').icons).toEqual({})
  })
})

describe('sampleRequest', () => {
  it('asks for the same label', () => {
    expect(sampleRequest(set, 'set')).toEqual({ viewMode: 'sets', setIds: ['set-uuid'] })
    expect(sampleRequest(set, 'rarity')).toEqual({
      viewMode: 'sets',
      setIds: ['set-uuid'],
      rarities: ['mythic'],
    })
    expect(sampleRequest(set, 'letter')).toEqual({
      viewMode: 'sets',
      setIds: ['set-uuid'],
      letters: ['A'],
    })
    expect(sampleRequest(set, 'typeDivider')).toEqual({
      viewMode: 'sets',
      setIds: ['set-uuid'],
      dividerTypes: ['Multicolor:Creature'],
    })
    expect(sampleRequest(set, 'types')).toEqual({
      viewMode: 'types',
      cardTypeIds: ['Blue:Instant'],
    })
  })

  it('asks for the name the sample shows', () => {
    const renamed = { ...set, item: { ...set.item, short_name: 'Mine' } }
    expect(sampleLabel(renamed, 'set').values.short_name).toBe('Mine')
    expect(sampleRequest(renamed, 'letter')).toEqual({
      viewMode: 'sets',
      setIds: ['set-uuid'],
      setNames: { 'set-uuid': 'Mine' },
      letters: ['A'],
    })
  })

  it('cannot ask for a set without its id', () => {
    expect(sampleRequest({ item: set.item }, 'set')).toBeNull()
    expect(sampleRequest({ item: set.item }, 'types')).not.toBeNull()
  })
})
