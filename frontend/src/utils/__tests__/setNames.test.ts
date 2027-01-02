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

  it('keeps a commander name within the length limit', () => {
    const long = set('x'.repeat(80) + ' Commander')
    expect(Array.from(defaultSetName(long))).toHaveLength(64)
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

  it('removes lone surrogates, which the backend cannot read', () => {
    expect(cleanSetName('\ud800')).toBe('')
    expect(cleanSetName('a\ud800b')).toBe('ab')
  })

  it('removes control characters without merging the words around them', () => {
    expect(cleanSetName('a \u0007 b')).toBe('a b')
    expect(cleanSetName('a\tb')).toBe('a b')
  })

  it('keeps emoji, which are whole code points', () => {
    expect(cleanSetName('🎴')).toBe('🎴')
  })
})

describe('printedSetNames', () => {
  it('lists the edited names and those that differ from the official ones', () => {
    const sets = [
      set('Star Trek Commander', 'commander', 'trc'),
      set('Bloomburrow', 'expansion', 'blb'),
      set('Final Fantasy Commander', 'commander', 'fic'),
    ]
    expect(printedSetNames(sets, { blb: 'Bunnies', fic: 'Final Fantasy Commander' })).toEqual({
      trc: 'CMDR Star Trek',
      blb: 'Bunnies',
      fic: 'Final Fantasy Commander',
    })
  })

  // The backend would cut an official name over 32 characters; the list shows it whole.
  it('keeps a long official name the user gave back to a set', () => {
    const name = 'Tales of Middle-earth Extras Commander'
    const sets = [set(name, 'commander', 'ltx')]
    expect(printedSetNames(sets, { ltx: name })).toEqual({ ltx: name })
  })

  it('with whole names, adds the long official names the backend would cut', () => {
    const name = 'A Made-up Set With Quite a Long Name'
    const sets = [set(name, 'expansion', 'ltr'), set('Bloomburrow', 'expansion', 'blb')]
    expect(printedSetNames(sets, {})).toEqual({})
    expect(printedSetNames(sets, {}, true)).toEqual({ ltr: name })
  })
})
