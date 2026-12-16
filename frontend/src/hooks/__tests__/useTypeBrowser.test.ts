import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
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
  it('opens the colors holding a restored selection', () => {
    const { result } = renderHook(() => useTypeBrowser(cardTypes, '', actions(['Blue:Sorcery'])))
    expect([...result.current.openGroups]).toEqual(['Blue'])
  })

  it('shows every matching color open during a search, then restores the groups', () => {
    const { result, rerender } = renderHook(
      ({ query }) => useTypeBrowser(cardTypes, query, actions()),
      { initialProps: { query: '' } }
    )
    expect(result.current.openGroups.size).toBe(0)

    rerender({ query: 'creature' })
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
