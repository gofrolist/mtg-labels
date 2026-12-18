/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { DrawOp, IconSizes, LabelLayout, LabelValues } from '../../../types/labelLayout'

/** A backend parity fixture from backend/tests/fixtures/label_layouts/. */
export function backendFixture<T>(name: string): T {
  const path = fileURLToPath(
    new URL(`../../../../../backend/tests/fixtures/label_layouts/${name}`, import.meta.url)
  )
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

export interface PlannerCase {
  name: string
  layout: LabelLayout
  width: number
  height: number
  margins: [number, number]
  values: LabelValues
  iconSizes: IconSizes
  ops: DrawOp[]
}

/** Assert `actual` equals `expected`, numbers within `tolerance`, with a path in the message. */
export function expectClose(
  actual: unknown,
  expected: unknown,
  tolerance: number,
  path = '$'
): void {
  if (typeof expected === 'number') {
    if (typeof actual !== 'number' || !(Math.abs(actual - expected) <= tolerance)) {
      throw new Error(`${path}: ${String(actual)} != ${expected}`)
    }
    return
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      throw new Error(`${path}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
    }
    expected.forEach((item, i) => expectClose(actual[i], item, tolerance, `${path}[${i}]`))
    return
  }
  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) {
      throw new Error(`${path}: ${JSON.stringify(actual)} is not an object`)
    }
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)])
    for (const key of keys) {
      expectClose(
        (actual as Record<string, unknown>)[key],
        (expected as Record<string, unknown>)[key],
        tolerance,
        `${path}.${key}`
      )
    }
    return
  }
  if (actual !== expected) {
    throw new Error(`${path}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
  }
}
