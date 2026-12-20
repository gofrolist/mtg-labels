import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

// Tests import their helpers from 'vitest' (no globals), so Testing Library
// can't register its own cleanup: unmount here, then forget anything a test saved
// (jsdom's storage; files on the node environment have no window).
afterEach(() => {
  cleanup()
  if (typeof window !== 'undefined') {
    window.localStorage.clear()
    window.sessionStorage.clear()
  }
})
