import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTheme } from '../useTheme'

// Mock matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

describe('useTheme', () => {
  beforeEach(() => {
    document.documentElement.classList.remove('dark')
  })

  it('initializes with light theme by default', () => {
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('toggles between light and dark themes', () => {
    const { result } = renderHook(() => useTheme())

    act(() => {
      result.current.toggleTheme()
    })

    expect(result.current.theme).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    act(() => {
      result.current.toggleTheme()
    })

    expect(result.current.theme).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('persists theme to localStorage', () => {
    const { result } = renderHook(() => useTheme())

    act(() => {
      result.current.toggleTheme()
    })

    expect(localStorage.getItem('mtg-label-theme')).toBe('"dark"')
  })

  it('does not save a theme the user never picked', () => {
    renderHook(() => useTheme())
    expect(localStorage.getItem('mtg-label-theme')).toBeNull()
  })

  it('follows OS theme changes until the user picks a theme', () => {
    const listeners: ((e: MediaQueryListEvent) => void)[] = []
    const query = {
      matches: false,
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.push(fn),
      removeEventListener: vi.fn(),
    }
    const original = window.matchMedia
    window.matchMedia = vi.fn().mockReturnValue(query) as unknown as typeof window.matchMedia
    try {
      const { result } = renderHook(() => useTheme())
      expect(result.current.theme).toBe('light')

      act(() => listeners.forEach(fn => fn({ matches: true } as MediaQueryListEvent)))
      expect(result.current.theme).toBe('dark')

      act(() => result.current.toggleTheme()) // explicit choice: light, saved
      act(() => listeners.forEach(fn => fn({ matches: true } as MediaQueryListEvent)))
      expect(result.current.theme).toBe('light')
    } finally {
      window.matchMedia = original
    }
  })

  it('restores theme from localStorage', () => {
    localStorage.setItem('mtg-label-theme', '"dark"')

    const { result } = renderHook(() => useTheme())

    expect(result.current.theme).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })
})
