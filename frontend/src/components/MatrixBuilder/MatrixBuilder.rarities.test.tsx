import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MatrixBuilder } from './MatrixBuilder'
import type { Rarity } from '../../types'

function baseProps(overrides: Partial<Parameters<typeof MatrixBuilder>[0]> = {}) {
  return {
    selectedSetCount: 1,
    sampleSet: { name: 'Secrets of Strixhaven', code: 'stx', releasedAt: '2021-04-23' },
    selectedTypeIds: [] as string[],
    groupedTypes: { White: ['Creature'] },
    alphabet: { mode: 'off' as const, customInput: '' },
    rarities: [] as Rarity[],
    dividersPerSet: 1,
    setLabelCount: 1,
    totalLabels: 1,
    onAlphabetChange: vi.fn(),
    onRaritiesChange: vi.fn(),
    onGoToSets: vi.fn(),
    onGoToTypes: vi.fn(),
    ...overrides,
  }
}

describe('MatrixBuilder rarities axis', () => {
  it('offers the four rarities, none ticked by default', () => {
    render(<MatrixBuilder {...baseProps()} />)
    for (const name of ['Common', 'Uncommon', 'Rare', 'Mythic']) {
      expect(screen.getByRole('checkbox', { name })).not.toBeChecked()
    }
  })

  it('shows the chosen rarities as ticked', () => {
    render(<MatrixBuilder {...baseProps({ rarities: ['rare'] })} />)
    expect(screen.getByRole('checkbox', { name: 'Rare' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Mythic' })).not.toBeChecked()
  })

  it('adds a rarity when ticked', () => {
    const onRaritiesChange = vi.fn()
    render(<MatrixBuilder {...baseProps({ rarities: ['rare'], onRaritiesChange })} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mythic' }))
    expect(onRaritiesChange).toHaveBeenCalledWith(['rare', 'mythic'])
  })

  it('removes a rarity when unticked', () => {
    const onRaritiesChange = vi.fn()
    render(<MatrixBuilder {...baseProps({ rarities: ['rare', 'mythic'], onRaritiesChange })} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Rare' }))
    expect(onRaritiesChange).toHaveBeenCalledWith(['mythic'])
  })

  it('previews the rarity in place of the release date, with a tinted symbol', () => {
    render(<MatrixBuilder {...baseProps({ rarities: ['rare', 'mythic'] })} />)
    expect(screen.getByText('STX - Rare')).toBeInTheDocument()
    expect(screen.queryByText('STX - April 2021')).not.toBeInTheDocument()
    expect(screen.getByTestId('preview-set-symbol')).toHaveStyle({ color: '#A58E4A' })
  })

  it('keeps the type on the second line, with only the symbol showing the rarity', () => {
    render(
      <MatrixBuilder
        {...baseProps({ rarities: ['mythic'], selectedTypeIds: ['White:Creature'] })}
      />
    )
    // Once on the Types axis button, once on the preview's second line.
    expect(screen.getByText('White - Creature', { selector: 'p' })).toBeInTheDocument()
    expect(screen.queryByText(/STX - Mythic/)).not.toBeInTheDocument()
    expect(screen.getByTestId('preview-set-symbol')).toHaveStyle({ color: '#BF4427' })
  })

  it('previews the sample set with a rarity when no set is selected', () => {
    render(
      <MatrixBuilder
        {...baseProps({ selectedSetCount: 0, sampleSet: null, rarities: ['common'] })}
      />
    )
    expect(screen.getByText('STX - Common')).toBeInTheDocument()
  })
})
