import { describe, it, expect } from 'vitest'
import indexHtml from '../../../index.html?raw'
import { API_BASE_URL } from '../baseUrl'

describe('API base URL', () => {
  it('always resolves to an http(s) origin, even when VITE_API_BASE_URL is unset', () => {
    // vite.config.ts fills in the production default, so this is never empty.
    expect(API_BASE_URL).toMatch(/^https?:\/\/[^/]+$/)
    expect(API_BASE_URL).toBe(import.meta.env.VITE_API_BASE_URL)
  })

  it('index.html takes the URL from the env instead of hardcoding it', () => {
    expect(indexHtml).not.toContain('mtg-labels.fly.dev')
    expect(indexHtml).toContain('%VITE_API_BASE_URL%')
  })
})
