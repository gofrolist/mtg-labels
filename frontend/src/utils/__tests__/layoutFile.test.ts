import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadLayout, MAX_IMPORT_BYTES, readLayoutFile } from '../layoutFile'
import type { LabelLayout } from '../../types/labelLayout'

const layout: LabelLayout = {
  version: 2,
  id: 'x',
  name: 'My Layout: v2',
  width: 189,
  height: 72,
  marginX: 7.2,
  marginY: 8,
  gap: 5,
  blocks: [],
}

const originalCreate = URL.createObjectURL
const originalRevoke = URL.revokeObjectURL
afterEach(() => {
  URL.createObjectURL = originalCreate
  URL.revokeObjectURL = originalRevoke
  vi.useRealTimers()
})

describe('downloadLayout', () => {
  it('downloads pretty JSON named after the layout', async () => {
    vi.useFakeTimers()
    let blob: Blob | undefined
    URL.createObjectURL = vi.fn((b: Blob) => {
      blob = b
      return 'blob:x'
    })
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      expect(this.download).toBe('my-layout-v2.json')
      expect(this.href).toBe('blob:x')
    })
    downloadLayout(layout)
    expect(click).toHaveBeenCalledOnce()
    expect(await blob!.text()).toBe(JSON.stringify(layout, null, 2) + '\n')
    vi.runAllTimers()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x')
    click.mockRestore()
  })
})

describe('readLayoutFile', () => {
  it('reads the text', async () => {
    const result = await readLayoutFile(new File(['{"a":1}'], 'a.json'))
    expect(result).toEqual({ ok: true, text: '{"a":1}' })
  })

  it('refuses a file that is too large to be a layout', async () => {
    const file = new File(['x'], 'big.json')
    Object.defineProperty(file, 'size', { value: MAX_IMPORT_BYTES + 1 })
    expect(await readLayoutFile(file)).toEqual({ ok: false, error: 'Layout is too large' })
  })

  it('reports an unreadable file', async () => {
    const file = new File(['x'], 'bad.json')
    file.text = () => Promise.reject(new Error('gone'))
    expect(await readLayoutFile(file)).toEqual({
      ok: false,
      error: 'the file could not be read',
    })
  })
})
