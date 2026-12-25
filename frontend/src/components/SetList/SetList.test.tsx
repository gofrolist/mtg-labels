import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SetList } from './SetList'
import { PencilIcon } from '../icons'
import type { MTGSet } from '../../types'

// Each row draws one pencil, so its calls count row renders without touching the rows.
vi.mock('../icons', async importOriginal => ({
  ...(await importOriginal<typeof import('../icons')>()),
  PencilIcon: vi.fn(() => null),
}))

const mockSets: MTGSet[] = [
  {
    id: 'set-1',
    name: 'Test Set 1',
    code: 'TS1',
    set_type: 'expansion',
    card_count: 100,
    released_at: '2023-01-01',
    icon_svg_uri: null,
    scryfall_uri: null,
  },
  {
    id: 'set-2',
    name: 'Test Set 2',
    code: 'TS2',
    set_type: 'expansion',
    card_count: 200,
    released_at: '2023-02-01',
    icon_svg_uri: null,
    scryfall_uri: null,
  },
]

describe('SetList', () => {
  it('renders grouped sets', () => {
    render(
      <SetList
        groupedSets={{ expansion: mockSets }}
        selectedSetIds={[]}
        quantities={{}}
        useCustomQuantity={false}
        onToggleSet={vi.fn()}
        onQuantityChange={vi.fn()}
        setNames={{}}
        onRenameSet={vi.fn()}
        onResetSetName={vi.fn()}
        openGroups={new Set(['expansion'])}
        onToggleGroup={vi.fn()}
      />
    )
    expect(screen.getByText('Test Set 1')).toBeInTheDocument()
    expect(screen.getByText('Test Set 2')).toBeInTheDocument()
  })

  it('titles a group with the readable name of its set type', () => {
    render(
      <SetList
        groupedSets={{ draft_innovation: mockSets }}
        selectedSetIds={[]}
        quantities={{}}
        useCustomQuantity={false}
        onToggleSet={vi.fn()}
        onQuantityChange={vi.fn()}
        setNames={{}}
        onRenameSet={vi.fn()}
        onResetSetName={vi.fn()}
      />
    )
    expect(screen.getByText('Draft Innovation')).toBeInTheDocument()
  })

  it('re-renders only the row that was renamed', () => {
    const props = {
      groupedSets: { expansion: mockSets },
      selectedSetIds: [],
      quantities: {},
      useCustomQuantity: false,
      onToggleSet: vi.fn(),
      onQuantityChange: vi.fn(),
      openGroups: new Set(['expansion']),
      onRenameSet: vi.fn(),
      onResetSetName: vi.fn(),
    }
    const { rerender } = render(<SetList {...props} setNames={{}} />)
    vi.mocked(PencilIcon).mockClear()

    rerender(<SetList {...props} setNames={{ 'set-1': 'Mine' }} />)
    expect(screen.getByText('Mine')).toBeInTheDocument()
    expect(PencilIcon).toHaveBeenCalledTimes(1)
  })

  it("shows a folded group's size, ticked sets and symbols", () => {
    const { container } = render(
      <SetList
        groupedSets={{ expansion: mockSets }}
        selectedSetIds={['set-2']}
        quantities={{}}
        useCustomQuantity={false}
        onToggleSet={vi.fn()}
        onQuantityChange={vi.fn()}
        setIconsMap={{ 'set-1': 'data:image/svg+xml,a', 'set-2': 'data:image/svg+xml,a' }}
        setNames={{}}
        onRenameSet={vi.fn()}
        onResetSetName={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Expansion' })).toHaveAccessibleDescription('1 of 2')
    expect(container.querySelectorAll('img')).toHaveLength(1)
  })
})
