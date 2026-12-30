// @vitest-environment node
/**
 * The frontend's copies of backend label-layout data must match the backend's: fonts
 * (the PDF draws with them; here as WOFF2), and byte for byte their licenses, the mana
 * symbols, the font width table and the field data. Refresh them with `bun run layout:sync`.
 */
/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { FONT_IDS, ICON_FIELD_IDS, TEXT_FIELD_IDS } from '../types/labelLayout'
import {
  MAX_LAYOUT_JSON_LENGTH,
  MAX_NAME_LENGTH,
  MAX_TEMPLATE_LENGTH,
} from '../utils/layoutValidation'
import { MAX_RESOLVED_TEXT_LENGTH } from '../utils/layoutEngine/planner'
import { MAX_DATE_FORMAT_LENGTH } from '../utils/layoutEngine/template'

const frontend = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const backend = (path: string) =>
  fileURLToPath(new URL(`../../../backend/${path}`, import.meta.url))

const fontFiles = readdirSync(backend('fonts')).filter(f => f.endsWith('.ttf'))
const licenseFiles = readdirSync(backend('fonts')).filter(f => f.endsWith('.txt'))
const webFont = (ttf: string) => ttf.replace(/\.ttf$/, '.woff2')
const manaFiles = readdirSync(backend('static/images')).filter(f => /^mana_.*\.svg$/.test(f))

describe('label layout assets match the backend', () => {
  it('converts exactly the backend fonts', () => {
    const converted = readdirSync(frontend('src/assets/fonts')).filter(f => f.endsWith('.woff2'))
    expect(converted.sort()).toEqual(fontFiles.map(webFont).sort())
  })

  it.each(fontFiles)('src/assets/fonts has %s as WOFF2, made from the current file', file => {
    const sources = JSON.parse(
      readFileSync(frontend('src/assets/fonts/sources.json'), 'utf8')
    ) as Record<string, string>
    const hash = createHash('sha256')
      .update(readFileSync(backend(`fonts/${file}`)))
      .digest('hex')
    expect(sources[file]).toBe(hash)
    const woff2 = readFileSync(frontend(`src/assets/fonts/${webFont(file)}`))
    expect(woff2.subarray(0, 4).toString('latin1')).toBe('wOF2')
  })

  it.each(licenseFiles)('src/assets/fonts/%s', file => {
    expect(readFileSync(frontend(`src/assets/fonts/${file}`))).toEqual(
      readFileSync(backend(`fonts/${file}`))
    )
  })

  it.each(manaFiles)('the Magic site has mana/%s', file => {
    expect(readFileSync(frontend(`src/games/mtg/public/mana/${file}`))).toEqual(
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
      expect(css).toContain(`url('./assets/fonts/${webFont(file)}')`)
    }
  })
})

describe('label layout ids match the backend', () => {
  const data = JSON.parse(readFileSync(frontend('src/data/label-fields.json'), 'utf8')) as {
    textFields: string[]
    iconFields: string[]
    limits: Record<string, number>
  }
  const metrics = JSON.parse(readFileSync(frontend('src/data/font-metrics.json'), 'utf8')) as object

  it('lists the same fields and fonts', () => {
    expect([...TEXT_FIELD_IDS].sort()).toEqual(data.textFields)
    expect([...ICON_FIELD_IDS].sort()).toEqual(data.iconFields)
    expect([...FONT_IDS].sort()).toEqual(Object.keys(metrics).sort())
  })

  it('uses the same date format limit', () => {
    expect(MAX_DATE_FORMAT_LENGTH).toBe(data.limits.maxDateFormatLength)
  })

  it('uses the same resolved text limit', () => {
    expect(MAX_RESOLVED_TEXT_LENGTH).toBe(data.limits.maxResolvedTextLength)
  })

  it('validates with the backend limits', () => {
    expect(MAX_LAYOUT_JSON_LENGTH).toBe(data.limits.maxLayoutJsonLength)
    expect(MAX_TEMPLATE_LENGTH).toBe(data.limits.maxTemplateLength)
    expect(MAX_NAME_LENGTH).toBe(data.limits.maxNameLength)
  })
})
