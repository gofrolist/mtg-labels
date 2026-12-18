// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { planLabel } from '../planner'
import { validateLayout } from '../../layoutValidation'
import { backendFixture, expectClose, type PlannerCase } from './fixtures'

const cases = backendFixture<PlannerCase[]>('planner-cases.json')

describe('planLabel matches the backend planner', () => {
  it('has cases', () => {
    expect(cases.length).toBeGreaterThan(50)
  })

  it.each(cases.map(c => [c.name, c] as const))('%s', (_name, c) => {
    const ops = planLabel(c.layout, c.width, c.height, c.values, c.iconSizes, c.margins)
    expectClose(ops, c.ops, 0.001)
  })
})

describe('every backend fixture layout is valid here', () => {
  it.each(cases.map(c => [c.name, c] as const))('%s', (_name, c) => {
    expect(validateLayout(c.layout)).toEqual({ ok: true, layout: c.layout })
  })
})
