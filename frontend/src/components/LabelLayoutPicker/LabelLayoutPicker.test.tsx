import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { classicLayout } from '../../utils/layoutEngine/classic'
import { LabelLayoutPicker } from './LabelLayoutPicker'
import { useLabelLayouts } from '../../hooks/useLabelLayouts'
import { labelGeometry } from '../../utils/templateUtils'

// jsdom can't lay anything out: the editor's drag libraries are covered by the browser check.
vi.mock('react-moveable', () => ({ default: () => null }))
vi.mock('react-selecto', () => ({ default: () => null }))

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

function setup(geo = geometry) {
  const hook = renderHook(() => useLabelLayouts())
  const picker = () => (
    <LabelLayoutPicker
      api={hook.result.current}
      geometry={geo}
      samples={[]}
      pdfTemplate={{ template: 'avery5160' }}
      unit="in"
    />
  )
  const view = render(picker())
  const rerender = () => view.rerender(picker())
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

  it('previews the first sample set with its icon', () => {
    const hook = renderHook(() => useLabelLayouts())
    const view = render(
      <LabelLayoutPicker
        api={hook.result.current}
        geometry={geometry}
        pdfTemplate={{ template: 'avery5160' }}
        unit="in"
        samples={[
          {
            id: 's',
            item: { name: 'Bloomburrow', code: 'blb', released_at: '2024-08-02' },
            iconUri: 'data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%2010%2010%22%3E%3C%2Fsvg%3E',
          },
        ]}
      />
    )
    const texts = [...view.container.querySelectorAll('text')].map(t => t.textContent)
    expect(texts[0]).toBe('Bloomburrow')
    expect(view.container.querySelector('image')).not.toBeNull()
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
      version: 2,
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

  it('round-trips Classic through export and import', async () => {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:x')
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() })
    const { hook } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Export' }))
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0]
    const exported = await blob.text()
    await userEvent.upload(
      screen.getByLabelText('Import layout file'),
      new File([exported], 'classic.json', { type: 'application/json' })
    )
    const imported = hook.result.current.selectedLayout
    expect(imported?.id).not.toBe('classic')
    expect(imported?.blocks).toEqual(classicLayout(geometry).blocks)
  })

  it('refuses a file that is too large without reading it', async () => {
    const { hook } = setup()
    const file = new File(['x'.repeat(256_001)], 'huge.json', { type: 'application/json' })
    const text = vi.spyOn(file, 'text')
    await userEvent.upload(screen.getByLabelText('Import layout file'), file)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Can't import huge.json: Layout is too large"
    )
    expect(text).not.toHaveBeenCalled()
    expect(hook.result.current.layouts).toEqual([])
  })

  it('says when a file could not be read', async () => {
    setup()
    const file = new File(['{}'], 'broken.json', { type: 'application/json' })
    vi.spyOn(file, 'text').mockRejectedValue(new Error('denied'))
    await userEvent.upload(screen.getByLabelText('Import layout file'), file)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Can't import broken.json: the file could not be read"
    )
  })

  it('shows no preview and cannot export Classic for an invalid label size', () => {
    setup({ ...geometry, label_width: 0 })
    expect(screen.queryByRole('img', { name: 'Label preview' })).toBeNull()
    expect(screen.getByText(/Fix the label size/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled()
  })

  it('opens the editor', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Edit…' }))
    expect(await screen.findByRole('dialog', { name: 'Label layout editor' })).toBeInTheDocument()
  })

  it('cannot edit without a valid label size', () => {
    setup({ ...geometry, label_width: 0 })
    expect(screen.getByRole('button', { name: 'Edit…' })).toBeDisabled()
  })

  it('drops the delete confirmation when the selection changes', async () => {
    const { hook, rerender } = setup()
    await userEvent.upload(
      screen.getByLabelText('Import layout file'),
      new File([layoutJson], 'big-code.json', { type: 'application/json' })
    )
    rerender()
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByRole('button', { name: 'Confirm delete' })).toHaveFocus()
    await userEvent.selectOptions(screen.getByLabelText('Label layout'), 'classic')
    rerender()
    expect(screen.queryByRole('button', { name: 'Confirm delete' })).toBeNull()
    expect(hook.result.current.layouts).toHaveLength(1)
  })
})

async function importAndConfirmDelete() {
  const ctx = setup()
  await userEvent.upload(
    screen.getByLabelText('Import layout file'),
    new File([layoutJson], 'big-code.json', { type: 'application/json' })
  )
  ctx.rerender()
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  return ctx
}

describe('LabelLayoutPicker delete confirmation', () => {
  it('drops a confirmation when the layout is deselected elsewhere', async () => {
    const { hook, rerender } = await importAndConfirmDelete()
    const id = hook.result.current.selectedId
    expect(screen.getByRole('button', { name: 'Confirm delete' })).toBeInTheDocument()
    act(() => {
      hook.result.current.select('classic')
    })
    rerender()
    act(() => {
      hook.result.current.select(id)
    })
    rerender()
    expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('returns focus to Delete after Cancel', async () => {
    await importAndConfirmDelete()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus()
  })

  it('moves focus to the layout list after deleting', async () => {
    const { rerender } = await importAndConfirmDelete()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
    rerender()
    expect(screen.getByLabelText('Label layout')).toHaveFocus()
  })

  it('says so when a switch could not be stored', async () => {
    await importAndConfirmDelete()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await userEvent.selectOptions(screen.getByLabelText('Label layout'), 'classic')
    expect(screen.getByRole('alert')).toHaveTextContent("Can't switch layout:")
    vi.restoreAllMocks()
  })

  it('says so when the deletion could not be stored', async () => {
    const { rerender } = await importAndConfirmDelete()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
    rerender()
    expect(screen.getByRole('alert')).toHaveTextContent("Can't delete Big code:")
    vi.restoreAllMocks()
  })
})
