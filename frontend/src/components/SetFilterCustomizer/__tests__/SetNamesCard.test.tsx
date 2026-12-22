import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MTGSet } from '../../../types'
import type { SetNames } from '../../../utils/setNames'
import { SetNamesCard } from '../SetNamesCard'

const allSets = [
  { id: 'a', name: 'Alpha Set' },
  { id: 'b', name: 'Beta Set' },
  { id: 'c', name: 'Gamma Core' },
] as MTGSet[]

function renderCard(setNames: Record<string, string>) {
  const props = { allSets, setNames, onReset: vi.fn(() => true), onResetAll: vi.fn(() => true) }
  render(<SetNamesCard {...props} />)
  return { props, user: userEvent.setup() }
}

/** The card with state, as App renders it: a reset removes the name, then the card re-renders. */
function renderStateful(initial: SetNames, resetResult = true) {
  function Harness() {
    const [names, setNames] = useState(initial)
    return (
      <SetNamesCard
        allSets={allSets}
        setNames={names}
        onReset={id => {
          if (!resetResult) return false
          setNames(prev => {
            const rest = { ...prev }
            delete rest[id]
            return rest
          })
          return true
        }}
        onResetAll={() => {
          if (!resetResult) return false
          setNames({})
          return true
        }}
      />
    )
  }
  render(<Harness />)
  return userEvent.setup()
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

  it('says the renamed sets are not in the list when only such names exist', () => {
    renderCard({ gone: 'Old' })
    expect(
      screen.getByText("The sets you renamed aren't in the current set list.")
    ).toBeInTheDocument()
  })

  it('waits for the set list before saying which sets are gone', () => {
    render(
      <SetNamesCard
        allSets={[]}
        setNames={{ a: 'Zed' }}
        onReset={vi.fn(() => true)}
        onResetAll={vi.fn(() => true)}
      />
    )
    expect(
      screen.getByText('Your renamed sets appear here once the set list has loaded.')
    ).toBeInTheDocument()
    expect(screen.queryByText(/aren't in the current set list/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset all names' })).toBeInTheDocument()
  })

  it('says how to rename a set when none is', () => {
    renderCard({})
    expect(screen.getByText(/pencil/)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('describes each reset button by its official name, so equal names can be told apart', () => {
    const twins = [
      { id: 'a', name: 'Alpha Set' },
      { id: 'b', name: 'Beta Set' },
    ] as MTGSet[]
    render(
      <SetNamesCard
        allSets={twins}
        setNames={{ a: 'Same', b: 'Same' }}
        onReset={vi.fn(() => true)}
        onResetAll={vi.fn(() => true)}
      />
    )
    const [first, second] = screen.getAllByRole('button', { name: 'Reset Same' })
    expect(first).toHaveAccessibleDescription('Alpha Set')
    expect(second).toHaveAccessibleDescription('Beta Set')
  })

  describe('focus after a reset', () => {
    // Names sort as One (a), Three (c), Two (b).
    const rows = { a: 'One', b: 'Two', c: 'Three' }

    it('moves to the row that takes the place of the first one reset', async () => {
      const user = renderStateful(rows)
      await user.click(screen.getByRole('button', { name: 'Reset One' }))
      expect(screen.getByRole('button', { name: 'Reset Three' })).toHaveFocus()
    })

    it('moves to the last row when the last one is reset', async () => {
      const user = renderStateful(rows)
      await user.click(screen.getByRole('button', { name: 'Reset Two' }))
      expect(screen.getByRole('button', { name: 'Reset Three' })).toHaveFocus()
    })

    it('moves to the group when the only row is reset', async () => {
      const user = renderStateful({ a: 'Zed' })
      await user.click(screen.getByRole('button', { name: 'Reset Zed' }))
      expect(screen.getByRole('group', { name: 'Set names' })).toHaveFocus()
    })

    it('moves to the group after Reset all names', async () => {
      const user = renderStateful(rows)
      await user.click(screen.getByRole('button', { name: 'Reset all names' }))
      expect(screen.getByRole('group', { name: 'Set names' })).toHaveFocus()
    })

    it('keeps focus on the button when the reset returns false', async () => {
      const user = renderStateful(rows, false)
      await user.click(screen.getByRole('button', { name: 'Reset One' }))
      expect(screen.getByRole('button', { name: 'Reset One' })).toHaveFocus()
    })
  })
})
