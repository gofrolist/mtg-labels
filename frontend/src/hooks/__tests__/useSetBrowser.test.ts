import { describe, it, expect, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { MTGSet } from '../../types'
import { SEARCH_EXPAND_DELAY_MS } from '../useSearchSettled'
import { useSetBrowser } from '../useSetBrowser'

const set = (id: string, name: string, set_type: string) =>
  ({ id, name, code: id, set_type, card_count: 100 }) as MTGSet
const sets = [
  set('dom', 'Dominaria', 'expansion'),
  set('khm', 'Kaldheim', 'expansion'),
  set('m21', 'Core Set 2021', 'core'),
]
const actions = {
  selectedSetIds: ['dom'],
  selectSets: vi.fn(),
  deselectSets: vi.fn(),
  selectAllSets: vi.fn(),
  deselectAllSets: vi.fn(),
  isAllSetsSelected: () => false,
}

describe('useSetBrowser', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps the group holding the selection open when the search hides the selected set', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(({ query }) => useSetBrowser(sets, query, actions), {
      initialProps: { query: '' },
    })
    const [expansion] = [...result.current.openGroups]
    expect(result.current.groupedSets[expansion]).toHaveLength(2)

    rerender({ query: 'kald' })
    expect(Object.keys(result.current.groupedSets)).toEqual([expansion])
    expect(result.current.openGroups.has(expansion)).toBe(true)
    act(() => {
      vi.advanceTimersByTime(SEARCH_EXPAND_DELAY_MS)
    })
    expect(result.current.openGroups.has(expansion)).toBe(true)
  })
})
