import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { SEARCH_EXPAND_DELAY_MS, useSearchSettled } from '../useSearchSettled'

const renderSearch = () =>
  renderHook(({ query }) => useSearchSettled(query), { initialProps: { query: '' } })
const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

describe('useSearchSettled', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('waits for a pause in typing, counted from the last keystroke', () => {
    const { result, rerender } = renderSearch()
    rerender({ query: 'a' })
    wait(SEARCH_EXPAND_DELAY_MS - 1)
    rerender({ query: 'al' })
    wait(SEARCH_EXPAND_DELAY_MS - 1)
    expect(result.current).toBe(false)
    wait(1)
    expect(result.current).toBe(true)
  })

  it('stays settled while the query is edited', () => {
    const { result, rerender } = renderSearch()
    rerender({ query: 'alp' })
    wait(SEARCH_EXPAND_DELAY_MS)
    rerender({ query: 'al' })
    expect(result.current).toBe(true)
  })

  it('resets at once when the search is cleared, and waits again for the next one', () => {
    const { result, rerender } = renderSearch()
    rerender({ query: 'alp' })
    wait(SEARCH_EXPAND_DELAY_MS)
    rerender({ query: ' ' })
    expect(result.current).toBe(false)
    rerender({ query: 'b' })
    expect(result.current).toBe(false)
    wait(SEARCH_EXPAND_DELAY_MS)
    expect(result.current).toBe(true)
  })
})
