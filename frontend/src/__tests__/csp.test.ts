// @vitest-environment node
/**
 * The Content-Security-Policy in vercel.json allows inline scripts only by
 * hash, never with 'unsafe-inline'. Editing an inline <script> in index.html
 * changes its hash, so this test fails until vercel.json is updated with the
 * new one (the browser would otherwise silently block the script).
 */
import { describe, it, expect } from 'vitest'
import indexHtml from '../../index.html?raw'
import vercelJson from '../../vercel.json'

function cspDirectives(): Map<string, string[]> {
  const csp = vercelJson.headers
    .flatMap(rule => rule.headers)
    .find(header => header.key === 'Content-Security-Policy')?.value
  if (!csp) throw new Error('vercel.json has no Content-Security-Policy header')
  return new Map(
    csp
      .split(';')
      .map(directive => directive.trim().split(/\s+/))
      .filter(parts => parts[0])
      .map(([name, ...sources]) => [name, sources])
  )
}

function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1])
}

async function sha256(text: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  )
  return `'sha256-${btoa(String.fromCharCode(...digest))}'`
}

describe('Content-Security-Policy', () => {
  it("script-src does not allow 'unsafe-inline'", () => {
    expect(cspDirectives().get('script-src')).not.toContain("'unsafe-inline'")
  })

  it('allows every inline script in index.html by its hash', async () => {
    const scripts = inlineScripts(indexHtml)
    expect(scripts.length).toBeGreaterThan(0)
    const scriptSrc = cspDirectives().get('script-src') ?? []
    for (const script of scripts) {
      expect(scriptSrc).toContain(await sha256(script))
    }
  })

  it('has no stale hashes for scripts that no longer exist', async () => {
    const current = new Set(await Promise.all(inlineScripts(indexHtml).map(sha256)))
    const hashes = (cspDirectives().get('script-src') ?? []).filter(s => s.startsWith("'sha256-"))
    expect(hashes.filter(h => !current.has(h))).toEqual([])
  })
})

describe('API prefetch', () => {
  it('preloads the API responses with markup instead of an inline script', () => {
    const preloads = [...indexHtml.matchAll(/<link\s[^>]*rel="preload"[^>]*>/g)].map(m => m[0])
    for (const path of ['/api/sets', '/api/set-icons?v=2']) {
      const link = preloads.find(tag => tag.includes(`href="%VITE_API_BASE_URL%${path}"`))
      expect(link).toBeDefined()
      // as="fetch" + crossorigin (anonymous) is what lets the app's fetch() reuse it.
      expect(link).toMatch(/\bas="fetch"/)
      expect(link).toMatch(/\scrossorigin(\s|\/|>)/)
    }
    expect(indexHtml).not.toContain('__prefetch')
  })
})
