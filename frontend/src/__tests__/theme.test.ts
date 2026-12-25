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
