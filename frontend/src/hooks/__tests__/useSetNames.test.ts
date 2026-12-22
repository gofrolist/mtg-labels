import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { MTGSet } from '../../types'
import { useSetNames } from '../useSetNames'

const KEY = 'mtg-label-set-names'
const trek = { id: 'trc', name: 'Star Trek Commander', set_type: 'commander' } as MTGSet
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown

function setup() {
  const { result } = renderHook(() => useSetNames())
  const rename = (text: string) => {
    let saved!: boolean
    act(() => {
      saved = result.current.renameSet(trek, text)
    })
    return saved
  }
  return { result, rename }
}

describe('useSetNames', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('stores a cleaned name', () => {
    const { result, rename } = setup()
    expect(rename('  My  Trek ')).toBe(true)
    expect(result.current.setNames).toEqual({ trc: 'My Trek' })
    expect(stored()).toEqual({ trc: 'My Trek' })
  })

  it('keeps the official name as an edit when the default differs', () => {
    const { result, rename } = setup()
    rename('Star Trek Commander')
    expect(result.current.setNames).toEqual({ trc: 'Star Trek Commander' })
  })

  it.each(['', '   ', 'CMDR Star Trek'])('drops the edit when saving %j', text => {
    const { result, rename } = setup()
    rename('Mine')
    expect(rename(text)).toBe(true)
    expect(result.current.setNames).toEqual({})
    expect(stored()).toBeNull()
  })

  it('resets one name, then all', () => {
    localStorage.setItem(KEY, JSON.stringify({ a: 'A', b: 'B', gone: 'C' }))
    const { result } = setup()
    act(() => void result.current.resetSetName('a'))
    expect(result.current.setNames).toEqual({ b: 'B', gone: 'C' })
    act(() => void result.current.resetAllSetNames())
    expect(result.current.setNames).toEqual({})
    expect(stored()).toBeNull()
  })

  it('drops only the invalid entries it reads', () => {
    localStorage.setItem(KEY, JSON.stringify({ a: 'A', b: 5, c: '  ', d: 'x'.repeat(70) }))
    expect(setup().result.current.setNames).toEqual({ a: 'A', d: 'x'.repeat(64) })
  })

  it('ignores stored data that is not an object', () => {
    localStorage.setItem(KEY, '["a"]')
    expect(setup().result.current.setNames).toEqual({})
  })

  it('reports a failed write and keeps the name, but not when nothing changes', () => {
    const { result, rename } = setup()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(rename('Mine')).toBe(false)
    expect(result.current.setNames).toEqual({})
    expect(rename('CMDR Star Trek')).toBe(true)
  })

  it('follows other tabs', () => {
    const { result } = setup()
    localStorage.setItem(KEY, JSON.stringify({ trc: 'Other tab' }))
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    })
    expect(result.current.setNames).toEqual({ trc: 'Other tab' })
  })
})
