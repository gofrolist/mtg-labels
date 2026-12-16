import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useSelection } from '../useSelection'

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {}
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString()
    },
    removeItem: (key: string) => {
      delete store[key]
    },
    clear: () => {
      store = {}
    },
  }
})()

Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
})

describe('useSelection', () => {
  beforeEach(() => {
    localStorageMock.clear()
  })

  it('works, unsaved, when localStorage throws', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    const getItem = vi.spyOn(localStorage, 'getItem').mockImplementation(blocked)
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(blocked)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { result } = renderHook(() => useSelection())
      expect(result.current.selection.selectedSetIds).toEqual([])
      act(() => result.current.toggleSetSelection('set-1'))
      expect(result.current.selection.selectedSetIds).toEqual(['set-1'])
    } finally {
      getItem.mockRestore()
      setItem.mockRestore()
      warn.mockRestore()
    }
  })

  it('keeps valid stored fields and drops mistyped ones', () => {
    localStorageMock.setItem(
      'mtg-label-selection-state',
      JSON.stringify({
        selectedSetIds: 'not-an-array',
        quantities: { abc: 3 },
        placeholders: 'oops',
        alphabet: { mode: 'bogus', customInput: '' },
      })
    )
    const { result } = renderHook(() => useSelection())

    expect(result.current.selection.selectedSetIds).toEqual([])
    expect(result.current.selection.quantities).toEqual({ abc: 3 })
    expect(result.current.selection.placeholders).toBe(0)
    expect(result.current.selection.alphabet).toEqual({ mode: 'off', customInput: '' })
    // The hook still works after loading corrupt state.
    act(() => result.current.toggleSetSelection('set-1'))
    expect(result.current.selection.selectedSetIds).toEqual(['set-1'])
  })

  it('clamps stored quantities and a negative stored skip count', () => {
    localStorageMock.setItem(
      'mtg-label-selection-state',
      JSON.stringify({ quantities: { a: 500, b: 0, c: 2.4, d: 'x' }, placeholders: -3 })
    )
    const { result } = renderHook(() => useSelection())

    expect(result.current.selection.quantities).toEqual({ a: 100, b: 1, c: 2 })
    expect(result.current.selection.placeholders).toBe(0)
  })

  it('rounds a typed quantity, as the types tab does', () => {
    const { result } = renderHook(() => useSelection())

    act(() => result.current.setQuantity('set-1', 2.6))

    expect(result.current.selection.quantities).toEqual({ 'set-1': 3 })
  })

  it('initializes with default state', () => {
    const { result } = renderHook(() => useSelection())
    expect(result.current.selection.selectedSetIds).toEqual([])
  })

  it('toggles set selection', () => {
    const { result } = renderHook(() => useSelection())

    act(() => {
      result.current.toggleSetSelection('set-1')
    })

    expect(result.current.selection.selectedSetIds).toContain('set-1')

    act(() => {
      result.current.toggleSetSelection('set-1')
    })

    expect(result.current.selection.selectedSetIds).not.toContain('set-1')
  })

  it('sets quantity', () => {
    const { result } = renderHook(() => useSelection())

    act(() => {
      result.current.setQuantity('set-1', 5)
    })

    expect(result.current.selection.quantities['set-1']).toBe(5)
  })

  it('clamps quantity to valid range', () => {
    const { result } = renderHook(() => useSelection())

    act(() => {
      result.current.setQuantity('set-1', 200)
    })

    expect(result.current.selection.quantities['set-1']).toBe(100)

    act(() => {
      result.current.setQuantity('set-1', 0)
    })

    expect(result.current.selection.quantities['set-1']).toBe(1)
  })

  it('reports whether every listed set is selected', () => {
    const { result } = renderHook(() => useSelection())
    expect(result.current.isAllSetsSelected([])).toBe(false)

    act(() => result.current.selectAllSets(['a', 'b']))
    expect(result.current.isAllSetsSelected(['a', 'b'])).toBe(true)
    expect(result.current.isAllSetsSelected(['b'])).toBe(true)
    expect(result.current.isAllSetsSelected(['a', 'c'])).toBe(false)

    act(() => result.current.toggleSetSelection('a'))
    expect(result.current.isAllSetsSelected(['a', 'b'])).toBe(false)
  })
})

describe('useSelection skip labels', () => {
  beforeEach(() => {
    localStorageMock.clear()
  })

  it('caps skip labels to the current template without losing the stored value', () => {
    const { result } = renderHook(() => useSelection())
    act(() => result.current.setTemplate('avery5160')) // 30 per page
    act(() => result.current.setPlaceholders(25))
    expect(result.current.selection.placeholders).toBe(25)

    act(() => result.current.setTemplate('averyl7160')) // 21 per page
    expect(result.current.selection.placeholders).toBe(20)

    act(() => result.current.setTemplate('avery5160'))
    expect(result.current.selection.placeholders).toBe(25)
  })

  it('caps skip labels for a custom grid', () => {
    const { result } = renderHook(() => useSelection())
    act(() => result.current.setPlaceholders(10))
    act(() =>
      result.current.setCustomTemplate({
        pageWidth: 8.5,
        pageHeight: 11,
        unit: 'in',
        marginTop: 0.5,
        marginLeft: 0.2,
        columns: 2,
        rows: 2,
        horizontalGap: 0,
        verticalGap: 0,
        labelWidth: 2,
        labelHeight: 1,
      })
    )
    expect(result.current.selection.placeholders).toBe(10) // custom grid not in use yet
    act(() => result.current.setUseCustomTemplate(true))
    expect(result.current.selection.placeholders).toBe(3)
  })

  it('keeps the selection object stable when nothing is capped', () => {
    const { result, rerender } = renderHook(() => useSelection())
    const first = result.current.selection
    rerender()
    expect(result.current.selection).toBe(first)
  })
})

describe('useSelection alphabet', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('defaults alphabet to off with empty input', () => {
    const { result } = renderHook(() => useSelection())
    expect(result.current.selection.alphabet).toEqual({ mode: 'off', customInput: '' })
  })

  it('updates alphabet via setAlphabet', () => {
    const { result } = renderHook(() => useSelection())
    act(() => {
      result.current.setAlphabet({ mode: 'custom', customInput: 'A-F' })
    })
    expect(result.current.selection.alphabet).toEqual({ mode: 'custom', customInput: 'A-F' })
  })
})
