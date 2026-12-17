// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { planLabel } from '../planner'
import { backendFixture, expectClose, type PlannerCase } from './fixtures'

const cases = backendFixture<PlannerCase[]>('planner-cases.json')

describe('planLabel matches the backend planner', () => {
  it('has cases', () => {
    expect(cases.length).toBeGreaterThan(50)
  })

  it.each(cases.map(c => [c.name, c] as const))('%s', (_name, c) => {
    const ops = planLabel(c.layout, c.width, c.height, c.values, c.iconSizes)
    expectClose(ops, c.ops, 0.001)
  })
})
