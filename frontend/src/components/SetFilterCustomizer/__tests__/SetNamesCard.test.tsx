import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MTGSet } from '../../../types'
import { SetNamesCard } from '../SetNamesCard'

const allSets = [
  { id: 'a', name: 'Alpha Set' },
  { id: 'b', name: 'Beta Set' },
  { id: 'c', name: 'Gamma Core' },
] as MTGSet[]

function renderCard(setNames: Record<string, string>) {
  const props = { allSets, setNames, onReset: vi.fn(), onResetAll: vi.fn() }
  render(<SetNamesCard {...props} />)
  return { props, user: userEvent.setup() }
}

describe('SetNamesCard', () => {
  it('lists the edited names in order, each with the official name', () => {
    renderCard({ a: 'Zed', c: 'Core' })
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual([
      'CoreGamma Core',
      'ZedAlpha Set',
    ])
  })

  it('resets one name or all of them', async () => {
    const { props, user } = renderCard({ a: 'Zed', c: 'Core' })
    await user.click(screen.getByRole('button', { name: 'Reset Zed' }))
    expect(props.onReset).toHaveBeenCalledExactlyOnceWith('a')
    await user.click(screen.getByRole('button', { name: 'Reset all names' }))
    expect(props.onResetAll).toHaveBeenCalledOnce()
  })

  it('can still reset names of sets that are gone', () => {
    renderCard({ gone: 'Old' })
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Reset all names' })).toBeInTheDocument()
  })

  it('says how to rename a set when none is', () => {
    renderCard({})
    expect(screen.getByText(/pencil/)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
