import { describe, it, expect, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { SEARCH_EXPAND_DELAY_MS } from '../useSearchSettled'
import { useTypeBrowser } from '../useTypeBrowser'

const cardTypes = {
  White: ['Creature', 'Instant'],
  Blue: ['Creature', 'Sorcery'],
  Red: ['Instant'],
}

function actions(selectedTypeIds: string[] = []) {
  return {
    selectedTypeIds,
    selectTypes: vi.fn(),
    deselectTypes: vi.fn(),
    selectAllTypes: vi.fn(),
    deselectAllTypes: vi.fn(),
  }
}

describe('useTypeBrowser', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens the colors holding a restored selection', () => {
    const { result } = renderHook(() => useTypeBrowser(cardTypes, '', actions(['Blue:Sorcery'])))
    expect([...result.current.openGroups]).toEqual(['Blue'])
  })

  it('opens every matching color once typing pauses, then restores the groups', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(
      ({ query }) => useTypeBrowser(cardTypes, query, actions()),
      { initialProps: { query: '' } }
    )
    expect(result.current.openGroups.size).toBe(0)

    rerender({ query: 'creature' })
    expect(result.current.openGroups.size).toBe(0)
    act(() => {
      vi.advanceTimersByTime(SEARCH_EXPAND_DELAY_MS)
    })
    expect([...result.current.openGroups].sort()).toEqual(['Blue', 'White'])

    rerender({ query: '' })
    expect(result.current.openGroups.size).toBe(0)
  })

  it('toggles a group open and closed outside a search', () => {
    const { result } = renderHook(() => useTypeBrowser(cardTypes, '', actions()))
    act(() => result.current.toggleGroup('Red'))
    expect(result.current.openGroups.has('Red')).toBe(true)
    act(() => result.current.toggleGroup('Red'))
    expect(result.current.openGroups.has('Red')).toBe(false)
  })
})
