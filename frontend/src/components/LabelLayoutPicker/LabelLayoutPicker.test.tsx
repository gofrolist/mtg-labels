import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LabelLayoutPicker, DEFAULT_LAYOUT_SAMPLE } from './LabelLayoutPicker'
import { useLabelLayouts } from '../../hooks/useLabelLayouts'
import { labelGeometry } from '../../utils/templateUtils'

const geometry = labelGeometry('avery5160', false, null)
const layoutJson = JSON.stringify({
  version: 1,
  id: 'mine',
  name: 'Big code',
  blocks: [
    {
      id: 'a',
      type: 'text',
      x: 0,
      y: 0,
      w: 1,
      h: 0.5,
      text: '[{code}]',
      font: 'InterRegular',
      size: 12,
    },
  ],
})

function setup() {
  const hook = renderHook(() => useLabelLayouts())
  const view = render(
    <LabelLayoutPicker
      api={hook.result.current}
      geometry={geometry}
      sample={DEFAULT_LAYOUT_SAMPLE}
    />
  )
  const rerender = () =>
    view.rerender(
      <LabelLayoutPicker
        api={hook.result.current}
        geometry={geometry}
        sample={DEFAULT_LAYOUT_SAMPLE}
      />
    )
  return { hook, view, rerender }
}

const originalCreate = URL.createObjectURL
const originalRevoke = URL.revokeObjectURL
afterEach(() => {
  URL.createObjectURL = originalCreate
  URL.revokeObjectURL = originalRevoke
})

describe('LabelLayoutPicker', () => {
  it('previews Classic by default', () => {
    const { view } = setup()
    expect(screen.getByLabelText('Label layout')).toHaveValue('classic')
    const texts = [...view.container.querySelectorAll('text')].map(t => t.textContent)
    expect(texts[0]).toBe('Duskmourn: House of Horror')
  })

  it('imports a layout from a file, selects it and previews it', async () => {
    const { hook, view, rerender } = setup()
    const file = new File([layoutJson], 'big-code.json', { type: 'application/json' })
    await userEvent.upload(screen.getByLabelText('Import layout file'), file)
    expect(hook.result.current.selectedLayout?.name).toBe('Big code')
    rerender()
    expect(screen.getByLabelText('Label layout')).toHaveDisplayValue('Big code')
    expect([...view.container.querySelectorAll('text')].map(t => t.textContent)).toEqual(['[DSK]'])
  })

  it('shows why an import was refused', async () => {
    setup()
    const file = new File(['{"version":1}'], 'bad.json', { type: 'application/json' })
    await userEvent.upload(screen.getByLabelText('Import layout file'), file)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Layout id must be 1 to 64 characters'
    )
  })

  it('exports the selected layout as JSON', async () => {
    // jsdom has no object URLs.
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:x')
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() })
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Export' }))
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0]
    expect(JSON.parse(await blob.text())).toMatchObject({
      version: 1,
      id: 'classic',
      name: 'Classic',
    })
  })

  it('deletes a saved layout after confirming', async () => {
    const { hook, rerender } = setup()
    await userEvent.upload(
      screen.getByLabelText('Import layout file'),
      new File([layoutJson], 'big-code.json', { type: 'application/json' })
    )
    rerender()
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
    expect(hook.result.current.layouts).toEqual([])
  })
})
