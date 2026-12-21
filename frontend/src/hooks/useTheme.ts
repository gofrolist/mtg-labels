import { useState, useEffect, useCallback } from 'react'
import type { ThemePreference } from '../types'
import { getStorageItem, setStorageItem } from '../utils/localStorage'

const THEME_STORAGE_KEY = 'theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'

function savedTheme(): ThemePreference | null {
  const saved = getStorageItem(THEME_STORAGE_KEY)
  return saved === 'light' || saved === 'dark' ? saved : null
}

function systemTheme(): ThemePreference {
  return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light'
}

/**
 * Theme state. Follows the OS setting until the user picks a theme; only that
 * explicit choice is saved, so a visitor who never toggles keeps following the
 * OS (also on later visits). index.html applies the same rule before first paint.
 */
export function useTheme() {
  const [theme, setThemeState] = useState<ThemePreference>(() => savedTheme() ?? systemTheme())

  // Apply theme to document
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('theme-switching')
    root.classList.toggle('dark', theme === 'dark')
    // Reading a size makes the browser apply the new colours now, while transitions are off.
    void root.offsetHeight
    root.classList.remove('theme-switching')
  }, [theme])

  // Track OS theme changes while there is no saved choice.
  useEffect(() => {
    const query = window.matchMedia?.(DARK_QUERY)
    if (!query?.addEventListener) return
    const onChange = (e: MediaQueryListEvent) => {
      if (savedTheme() === null) setThemeState(e.matches ? 'dark' : 'light')
    }
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next)
    setStorageItem(THEME_STORAGE_KEY, next)
  }, [])

  const toggleTheme = useCallback(
    () => setTheme(theme === 'light' ? 'dark' : 'light'),
    [setTheme, theme]
  )

  return { theme, toggleTheme, setTheme }
}
