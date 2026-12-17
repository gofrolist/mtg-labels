// @vitest-environment node
/**
 * The frontend's copies of backend label-layout data must be byte-for-byte the
 * backend's: fonts (the PDF draws with them), mana symbols, the font width table
 * and the field data. Refresh them with `bun run layout:sync`.
 */
/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const frontend = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const backend = (path: string) =>
  fileURLToPath(new URL(`../../../backend/${path}`, import.meta.url))

const fontFiles = readdirSync(backend('fonts')).filter(f => /\.(ttf|txt)$/.test(f))
const manaFiles = readdirSync(backend('static/images')).filter(f => /^mana_.*\.svg$/.test(f))

describe('label layout assets match the backend', () => {
  it.each(fontFiles)('public/fonts/%s', file => {
    expect(readFileSync(frontend(`public/fonts/${file}`))).toEqual(
      readFileSync(backend(`fonts/${file}`))
    )
  })

  it.each(manaFiles)('public/mana/%s', file => {
    expect(readFileSync(frontend(`public/mana/${file}`))).toEqual(
      readFileSync(backend(`static/images/${file}`))
    )
  })

  it.each(['font-metrics.json', 'label-fields.json'])('src/data/%s', file => {
    expect(readFileSync(frontend(`src/data/${file}`), 'utf8')).toBe(
      readFileSync(backend(`tests/fixtures/label_layouts/${file}`), 'utf8')
    )
  })

  it('declares an @font-face for every font', () => {
    const css = readFileSync(frontend('src/index.css'), 'utf8')
    const metrics = JSON.parse(
      readFileSync(frontend('src/data/font-metrics.json'), 'utf8')
    ) as Record<string, { file: string }>
    for (const [id, { file }] of Object.entries(metrics)) {
      expect(css).toContain(`font-family: '${id}';`)
      expect(css).toContain(`url('/fonts/${file}')`)
    }
  })
})
