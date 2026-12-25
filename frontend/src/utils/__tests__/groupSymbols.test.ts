import { describe, expect, it } from 'vitest'
import { groupSymbols } from '../groupSymbols'

const sets = (...ids: string[]) => ids.map(id => ({ id }))

describe('groupSymbols', () => {
  it('shows a symbol that several sets share once', () => {
    const icons = { a: 'data:1', b: 'data:1', c: 'data:2' }
    expect(groupSymbols(sets('a', 'b', 'c'), icons)).toEqual(['data:1', 'data:2'])
  })

  it('skips sets without a symbol', () => {
    expect(groupSymbols(sets('a', 'b'), { b: 'data:2' })).toEqual(['data:2'])
  })

  it('stops at six', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    const icons = Object.fromEntries(ids.map(id => [id, `data:${id}`]))
    expect(groupSymbols(sets(...ids), icons)).toEqual(ids.slice(0, 6).map(id => `data:${id}`))
  })

  it('is empty while the icons load', () => {
    expect(groupSymbols(sets('a'), undefined)).toEqual([])
  })
})
