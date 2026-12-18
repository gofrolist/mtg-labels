import { describe, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SampleBar } from './SampleBar'
import { DEFAULT_LAYOUT_SAMPLE } from '../LabelLayoutPicker/LabelLayoutPicker'

function setup(overrides: Partial<ComponentProps<typeof SampleBar>> = {}) {
  const props: ComponentProps<typeof SampleBar> = {
    samples: [DEFAULT_LAYOUT_SAMPLE],
    sampleIndex: 0,
    onSampleChange: vi.fn(),
    kind: 'set',
    onKindChange: vi.fn(),
    showHidden: false,
    onShowHiddenChange: vi.fn(),
    zoom: 'fit',
    onZoomChange: vi.fn(),
    ...overrides,
  }
  render(<SampleBar {...props} />)
  return props
}

describe('SampleBar', () => {
  it('reports the label kind as pressed and changes it', async () => {
    const props = setup()
    expect(screen.getByRole('group', { name: 'Label kind' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set' })).toHaveAttribute('aria-pressed', 'true')
    const divider = screen.getByRole('button', { name: 'Rarity divider' })
    expect(divider).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(divider)
    expect(props.onKindChange).toHaveBeenCalledWith('rarity')
  })

  it('disables the sample set for the types kind', () => {
    setup({ kind: 'types' })
    expect(screen.getByLabelText('Sample set')).toBeDisabled()
  })

  it('maps fit and numeric zoom values', async () => {
    const props = setup({ zoom: 2 })
    const zoom = screen.getByLabelText('Zoom')
    expect(zoom).toHaveValue('2')
    await userEvent.selectOptions(zoom, 'fit')
    expect(props.onZoomChange).toHaveBeenLastCalledWith('fit')
    await userEvent.selectOptions(zoom, '3')
    expect(props.onZoomChange).toHaveBeenLastCalledWith(3)
  })
})
