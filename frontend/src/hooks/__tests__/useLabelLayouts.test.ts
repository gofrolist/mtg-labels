import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useLabelLayouts } from '../useLabelLayouts'

const KEY = 'mtg-label-label-layouts'
const json = (id = 'mine', name = 'Mine') =>
  JSON.stringify({
    version: 1,
    id,
    name,
    blocks: [
      {
        id: 'a',
        type: 'text',
        x: 0,
        y: 0,
        w: 1,
        h: 0.5,
        text: '{code}',
        font: 'InterRegular',
        size: 12,
      },
    ],
  })

describe('useLabelLayouts', () => {
  it('starts on Classic with nothing saved', () => {
    const { result } = renderHook(() => useLabelLayouts())
    expect(result.current.selectedId).toBe('classic')
    expect(result.current.selectedLayout).toBeNull()
    expect(result.current.layouts).toEqual([])
  })

  it('imports a layout under a new id and selects it', () => {
    const { result } = renderHook(() => useLabelLayouts())
    let outcome!: ReturnType<typeof result.current.importLayout>
    act(() => {
      outcome = result.current.importLayout(json())
    })
    expect(outcome.ok).toBe(true)
    expect(result.current.layouts).toHaveLength(1)
    expect(result.current.layouts[0].id).not.toBe('mine')
    expect(result.current.selectedLayout?.name).toBe('Mine')
    expect(JSON.parse(localStorage.getItem(KEY)!).selectedId).toBe(result.current.selectedId)
  })

  it('reports an invalid import and keeps the state', () => {
    const { result } = renderHook(() => useLabelLayouts())
    let outcome!: ReturnType<typeof result.current.importLayout>
    act(() => {
      outcome = result.current.importLayout('{"version":2}')
    })
    expect(outcome.ok).toBe(false)
    expect(result.current.layouts).toEqual([])
  })

  it('falls back to Classic when the selected layout is deleted', () => {
    const { result } = renderHook(() => useLabelLayouts())
    act(() => {
      result.current.importLayout(json())
    })
    const id = result.current.selectedId
    act(() => result.current.deleteLayout(id))
    expect(result.current.selectedId).toBe('classic')
    expect(result.current.layouts).toEqual([])
  })

  it('drops corrupt stored entries and an unknown selection', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        selectedId: 'gone',
        layouts: [JSON.parse(json('ok')), { version: 1, id: 'bad' }],
      })
    )
    const { result } = renderHook(() => useLabelLayouts())
    expect(result.current.layouts.map(l => l.id)).toEqual(['ok'])
    expect(result.current.selectedId).toBe('classic')
  })

  it('follows changes made in another tab', () => {
    const { result } = renderHook(() => useLabelLayouts())
    act(() => {
      localStorage.setItem(
        KEY,
        JSON.stringify({ selectedId: 'ok', layouts: [JSON.parse(json('ok'))] })
      )
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    })
    expect(result.current.selectedLayout?.id).toBe('ok')
  })

  it('saves a new layout and replaces one with the same id', () => {
    const { result } = renderHook(() => useLabelLayouts())
    const layout = JSON.parse(json('x', 'First'))
    act(() => result.current.saveLayout({ ...layout, gap: 5, blocks: layout.blocks }))
    act(() => result.current.saveLayout({ ...result.current.layouts[0], name: 'Renamed' }))
    expect(result.current.layouts.map(l => l.name)).toEqual(['Renamed'])
  })

  it('never keeps a stored layout under the id classic', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        selectedId: 'classic',
        layouts: [JSON.parse(json('classic', 'Fake')), JSON.parse(json('ok'))],
      })
    )
    const { result } = renderHook(() => useLabelLayouts())
    expect(result.current.layouts.map(l => l.id)).toEqual(['ok'])
  })

  it('refuses to save a layout under the id classic', () => {
    const { result } = renderHook(() => useLabelLayouts())
    act(() => result.current.saveLayout(JSON.parse(json('classic', 'Fake'))))
    expect(result.current.layouts).toEqual([])
    expect(result.current.selectedId).toBe('classic')
  })
})
