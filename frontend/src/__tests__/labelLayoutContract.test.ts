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
