import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useCustomTemplates } from '../useCustomTemplates'
import { STORAGE_PREFIX } from '../../utils/localStorage'
import type { CustomTemplateDimensions } from '../../types'

const STORAGE_KEY = `${STORAGE_PREFIX}custom-templates`

const LETTER: CustomTemplateDimensions = {
  unit: 'in',
  pageWidth: 8.5,
  pageHeight: 11,
  marginLeft: 0.19,
  marginTop: 0.5,
  columns: 3,
  rows: 10,
  horizontalGap: 0.12,
  verticalGap: 0,
  labelWidth: 2.63,
  labelHeight: 1,
}

function storedNames(): string[] {
  const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as { name: string }[]
  return stored.map(t => t.name)
}

describe('useCustomTemplates', () => {
  beforeEach(() => localStorage.clear())

  it('saves, updates and deletes templates in storage', () => {
    const { result } = renderHook(() => useCustomTemplates())
    let id = ''
    act(() => {
      id = result.current.saveTemplate('Letter', LETTER, true).id
    })
    expect(storedNames()).toEqual(['Letter'])

    expect(renderHook(() => useCustomTemplates()).result.current.loadTemplate(id)).toEqual({
      id,
      name: 'Letter',
      template: LETTER,
      cropMarks: true,
    })

    act(() => result.current.updateTemplate(id, { ...LETTER, rows: 9 }, false))
    expect(result.current.loadTemplate(id)).toMatchObject({
      template: { rows: 9 },
      cropMarks: false,
    })

    act(() => result.current.deleteTemplate(id))
    expect(result.current.templates).toEqual([])
    expect(storedNames()).toEqual([])
  })

  it("doesn't drop a template another tab saved since this one loaded", () => {
    // Two tabs share one localStorage; each hook stands for one tab.
    const tabA = renderHook(() => useCustomTemplates())
    const tabB = renderHook(() => useCustomTemplates())

    act(() => {
      tabA.result.current.saveTemplate('From A', LETTER, false)
    })
    act(() => {
      tabB.result.current.saveTemplate('From B', LETTER, false)
    })

    expect(storedNames()).toEqual(['From A', 'From B'])
  })

  it('picks up changes another tab makes', () => {
    const { result } = renderHook(() => useCustomTemplates())
    const other = [{ id: 'x', name: 'Other tab', template: LETTER }]
    localStorage.setItem(STORAGE_KEY, JSON.stringify(other))

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    })

    expect(result.current.templates.map(t => t.name)).toEqual(['Other tab'])
  })
})
