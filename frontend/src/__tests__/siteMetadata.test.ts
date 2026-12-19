// @vitest-environment node
/**
 * What crawlers and link previews read: the Open Graph card, robots.txt and the
 * sitemap must name the same site and only files that exist.
 */
/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import indexHtml from '../../index.html?raw'
import vercelJson from '../../vercel.json'

const publicFile = (path: string) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url))
const canonical = /<link rel="canonical" href="([^"]+)"/.exec(indexHtml)?.[1] ?? ''
const og = (name: string) =>
  new RegExp(`<meta\\s+property="og:${name}"\\s+content="([^"]+)"`).exec(indexHtml)?.[1]

describe('link preview', () => {
  it('points at this site, by absolute URL', () => {
    expect(canonical).toMatch(/^https:\/\/.+\/$/)
    expect(og('url')).toBe(canonical)
    expect(og('title')).toBeTruthy()
    expect(og('description')).toBeTruthy()
  })

  it('has an image of the size it declares', () => {
    const url = og('image') ?? ''
    expect(url.startsWith(canonical)).toBe(true)
    const png = readFileSync(publicFile(url.slice(canonical.length)))
    // A PNG's width and height are big-endian at bytes 16 and 20.
    expect(String(png.readUInt32BE(16))).toBe(og('image:width'))
    expect(String(png.readUInt32BE(20))).toBe(og('image:height'))
  })
})

describe('crawler files', () => {
  it('robots.txt names a sitemap that exists and lists the page', () => {
    const sitemap = /^Sitemap: (.+)$/m.exec(readFileSync(publicFile('robots.txt'), 'utf8'))?.[1]
    expect(sitemap?.startsWith(canonical)).toBe(true)
    const xml = readFileSync(publicFile(sitemap!.slice(canonical.length)), 'utf8')
    expect(xml).toContain(`<loc>${canonical}</loc>`)
  })

  it('unknown paths get the 404 page, not the app', () => {
    // The app is one page with no router. A rewrite to index.html would answer 200 for a
    // missing file, and a tab from before a deploy would get HTML for a chunk (chunkReload.ts).
    expect(vercelJson).not.toHaveProperty('rewrites')
    expect(existsSync(publicFile('404.html'))).toBe(true)
  })
})
