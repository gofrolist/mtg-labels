// @vitest-environment node
/**
 * What crawlers and link previews read: the Open Graph card, structured data, the
 * About text, robots.txt and the sitemap. They must name the same site, only files
 * that exist, and what the app really offers. `bun run test:pokemon` checks the Pokémon site.
 */
/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import indexHtml from '../../index.html?raw'
import vercelJson from '../../vercel.json'
import { LABEL_TEMPLATES } from '../constants/templates'

const GAME_ID = process.env.VITE_GAME || 'mtg'
/** Credits and notices each game's page must show. */
const CREDITS: Record<string, string[]> = {
  mtg: ['https://company.wizards.com/en/legal/fancontentpolicy', 'https://scryfall.com/'],
  pokemon: ['not affiliated with', 'The Pokémon Company', 'hexcalibur01000 and SilphGhost'],
}

const publicFile = (path: string) =>
  fileURLToPath(new URL(`../games/${GAME_ID}/public/${path}`, import.meta.url))
const canonical = /<link rel="canonical" href="([^"]+)"/.exec(indexHtml)?.[1] ?? ''
const og = (name: string) =>
  new RegExp(`<meta\\s+property="og:${name}"\\s+content="([^"]+)"`).exec(indexHtml)?.[1]

describe('page text', () => {
  it('has every part of the game filled in', () => {
    expect(indexHtml).not.toMatch(/<!-- @game [\w.]+ -->/)
  })

  it('is kept out of the page that all games share', () => {
    const shared = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    expect(shared).not.toMatch(/magic|mtg label|scryfall|wizards|vercel\.app/i)
  })

  it('has one title, the one link previews show', () => {
    const titles = [...indexHtml.matchAll(/<title>([^<]*)<\/title>/g)].map(m => m[1])
    expect(titles).toEqual([og('title')])
  })
})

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

describe('structured data', () => {
  it('is valid JSON about this site', () => {
    const json = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(indexHtml)?.[1]
    const data = JSON.parse(json ?? '') as Record<string, unknown>
    expect(data['@type']).toBe('WebApplication')
    expect(data.name).toBe(og('title'))
    expect(data.url).toBe(canonical)
    expect(data.image).toBe(og('image'))
  })
})

describe('About section', () => {
  // Outside #root, which React replaces: it is there without JavaScript.
  const footer = indexHtml.slice(indexHtml.indexOf('<footer'), indexHtml.indexOf('</footer>'))

  const names = Object.values(LABEL_TEMPLATES).map(t => t.name)

  it.each(names.filter(n => n.startsWith('Avery ')))('names the %s template', name => {
    expect(footer).toContain(name.replace('Avery ', ''))
  })

  it('names the sticky sheets', () => {
    expect(names.filter(n => n.startsWith('Sticky '))).toEqual([
      'Sticky sheets (A4)',
      'Sticky sheets (Letter)',
    ])
    expect(footer.replace(/\s+/g, ' ')).toContain('plain sticky sheets in A4 and Letter size')
  })

  it.each(
    Object.values(LABEL_TEMPLATES)
      .filter(t => t.roll)
      .map(t => t.name)
  )('names the %s', name => {
    const text = footer.replace(/\s+/g, ' ')
    // "DYMO 30252 and 30334": the number is enough once the brand is there.
    const [brand, ...rest] = name.replace(/ roll$/, '').split(' ')
    expect(text).toContain(brand)
    expect(text).toContain(rest.join(' '))
  })

  it.each(CREDITS[GAME_ID])('keeps the notice or credit "%s"', credit => {
    expect(footer.replace(/\s+/g, ' ')).toContain(credit)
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
