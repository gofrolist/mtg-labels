// @vitest-environment node
/** The theme in src/index.css: the heading font it ships, and text that stays readable. */
/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)))
const css = read('src/index.css').toString('utf8')

describe('heading font', () => {
  const FONT = 'src/assets/EBGaramond-Heading.woff2'

  it('is a small WOFF2, since it is on the first screen', () => {
    const font = read(FONT)
    expect(font.subarray(0, 4).toString('latin1')).toBe('wOF2')
    expect(font.length).toBeLessThan(40 * 1024)
  })

  it('is declared, and preloaded from the same file', () => {
    expect(css).toContain("font-family: 'EBGaramondHeading';")
    expect(css).toContain("url('./assets/EBGaramond-Heading.woff2')")
    expect(read('index.html').toString('utf8')).toContain(`href="/${FONT}"`)
  })
})

type Rgb = [number, number, number]

/** The `--mtg-*` colours a rule sets. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`)
  const block = css.slice(start, css.indexOf('\n}', start))
  return Object.fromEntries(
    [...block.matchAll(/--mtg-([\w-]+): (#[0-9a-f]{6}|rgba\([^)]*\));/g)].map(m => [m[1], m[2]])
  )
}

/** A colour as it looks painted over `under`. */
function paint(color: string, under: Rgb): Rgb {
  if (color.startsWith('#')) {
    return [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)) as Rgb
  }
  const [r, g, b, alpha] = color.match(/[\d.]+/g)!.map(Number)
  return [r, g, b].map((c, i) => c * alpha + under[i] * (1 - alpha)) as Rgb
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map(c => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

const light = tokens(':root')
// The dark theme inherits what it doesn't set.
const THEMES = { light, dark: { ...light, ...tokens('.dark') } }
const SURFACES = ['bg', 'card-bg', 'section-bg', 'input-bg']
const TEXTS = ['text', 'text-muted', 'accent-text', 'danger', 'warning']

describe.each(Object.entries(THEMES))('%s theme contrast', (_, theme) => {
  const card = paint(theme['card-bg'], [0, 0, 0])

  it.each(SURFACES.flatMap(surface => TEXTS.map(text => [text, surface])))(
    '%s on %s',
    (text, surface) => {
      const under = paint(theme[surface], [0, 0, 0])
      expect(contrast(paint(theme[text], under), under)).toBeGreaterThanOrEqual(4.5)
    }
  )

  it.each(['selected', 'selected-hover'])('text on a row tinted %s', tint => {
    const row = paint(theme[tint], card)
    expect(contrast(paint(theme.text, row), row)).toBeGreaterThanOrEqual(4.5)
  })

  it('accent on the top bar, and text on the accent', () => {
    const accent = paint(theme.accent, card)
    expect(contrast(accent, paint(theme.nav, card))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(paint(theme['on-accent'], accent), accent)).toBeGreaterThanOrEqual(4.5)
  })
})
