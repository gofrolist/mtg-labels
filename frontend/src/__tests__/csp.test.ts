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
import { POSTHOG_HOST } from '../utils/analytics'
import viteConfigSource from '../../vite.config.ts?raw'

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

/** The inline scripts that run. JSON-LD is data: browsers don't check it against script-src. */
function inlineScripts(html: string): string[] {
  const inline = html.matchAll(
    /<script(?![^>]*\bsrc=)(?![^>]*\bapplication\/ld\+json\b)[^>]*>([\s\S]*?)<\/script>/g
  )
  return [...inline].map(m => m[1])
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

describe('Content-Security-Policy sources', () => {
  it("lets each game's app reach its production API", () => {
    // Read from source: vite.config.ts belongs to the node tsconfig project.
    const block = /DEFAULT_API_BASE_URLS[^{]*\{([^}]*)\}/.exec(viteConfigSource)?.[1] ?? ''
    const urls = [...block.matchAll(/(\w+): '([^']+)'/g)]
    expect(urls.map(([, game]) => game)).toEqual(['mtg', 'pokemon'])
    // Moving a backend (or changing a default URL) without updating connect-src
    // would block every API call in production, silently.
    for (const [, , url] of urls) {
      expect(cspDirectives().get('connect-src')).toContain(new URL(url).origin)
    }
  })

  it('lets usage statistics reach PostHog', () => {
    expect(cspDirectives().get('connect-src')).toContain(POSTHOG_HOST)
  })

  it('allows the Scryfall icon CDN as an image source', () => {
    // Sets whose icon isn't in /api/set-icons fall back to Scryfall's SVG URL.
    expect(cspDirectives().get('img-src')).toContain('https://svgs.scryfall.io')
  })

  it('lets the layout editor show its PDF preview in a frame', () => {
    // The preview is a blob: URL in an <iframe>; plugins stay blocked (object-src 'none').
    expect(cspDirectives().get('frame-src')).toEqual(["'self'", 'blob:'])
  })
})

describe('Security headers', () => {
  const headers = new Map(
    vercelJson.headers.find(rule => rule.source === '/(.*)')?.headers.map(h => [h.key, h.value])
  )

  it('blocks <base> hijacking and plugin content', () => {
    // base-uri and object-src don't fall back to default-src.
    expect(cspDirectives().get('base-uri')).toEqual(["'none'"])
    expect(cspDirectives().get('object-src')).toEqual(["'none'"])
  })

  it('sends the standard hardening headers on every page', () => {
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
    expect(headers.get('Permissions-Policy')).toContain('camera=()')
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
