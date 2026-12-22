import { describe, expect, it } from 'vitest'
import type { MTGSet } from '../../types'
import { cleanSetName, defaultSetName, displaySetName, printedSetNames } from '../setNames'

const set = (name: string, set_type = 'commander', id = name) => ({ id, name, set_type }) as MTGSet

describe('defaultSetName', () => {
  it.each([
    ['Star Trek Commander', 'CMDR Star Trek'],
    ['Marvel Super Heroes Commander', 'CMDR Marvel Super Heroes'],
    ['Duskmourn: House of Horror Commander', 'CMDR Duskmourn: House of Horror'],
    // The built-in names win over the rule.
    ['Tales of Middle-earth Commander', 'CMDR The Lord of the Rings'],
    ['Starter Commander Decks', 'CMDR Starter Decks'],
    // Commander sets the rule must leave alone.
    ['Commander 2021', 'Commander 2021'],
    ['Fallout', 'Fallout'],
    ['Doctor Who', 'Doctor Who'],
  ])('calls %s %s', (name, expected) => {
    expect(defaultSetName(set(name))).toBe(expected)
  })

  it('applies the commander rule to commander sets only', () => {
    expect(defaultSetName(set('Some Commander', 'expansion'))).toBe('Some Commander')
  })

  it('uses the built-in names of other sets', () => {
    expect(defaultSetName(set('Duel Decks: Elves vs. Goblins', 'duel_deck'))).toBe(
      'DD: Elves vs. Goblins'
    )
    expect(defaultSetName(set('constructor', 'expansion'))).toBe('constructor')
  })
})

describe('displaySetName', () => {
  it('prefers the edited name', () => {
    const trek = set('Star Trek Commander', 'commander', 'trc')
    expect(displaySetName(trek, {})).toBe('CMDR Star Trek')
    expect(displaySetName(trek, { trc: 'Trek' })).toBe('Trek')
  })
})

describe('cleanSetName', () => {
  it('tidies whitespace, control characters and length', () => {
    expect(cleanSetName('  My\t\n set\u0007 ')).toBe('My set')
    expect(cleanSetName('   ')).toBe('')
    expect(Array.from(cleanSetName('🎴'.repeat(70)))).toHaveLength(64)
  })
})

describe('printedSetNames', () => {
  it('lists the names that differ from the official ones', () => {
    const sets = [
      set('Star Trek Commander', 'commander', 'trc'),
      set('Bloomburrow', 'expansion', 'blb'),
      set('Final Fantasy Commander', 'commander', 'fic'),
    ]
    expect(printedSetNames(sets, { blb: 'Bunnies', fic: 'Final Fantasy Commander' })).toEqual({
      trc: 'CMDR Star Trek',
      blb: 'Bunnies',
    })
  })
})
