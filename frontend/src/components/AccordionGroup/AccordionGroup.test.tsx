import type { ComponentProps } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AccordionGroup } from './AccordionGroup'

describe('AccordionGroup', () => {
  it('renders group title', () => {
    render(
      <AccordionGroup title="Test Group" isOpen={false} onToggle={vi.fn()}>
        <div>Content</div>
      </AccordionGroup>
    )
    expect(screen.getByText('Test Group')).toBeInTheDocument()
  })

  it('calls onToggle when header is clicked', () => {
    const onToggle = vi.fn()
    render(
      <AccordionGroup title="Test Group" isOpen={false} onToggle={onToggle}>
        <div>Content</div>
      </AccordionGroup>
    )
    fireEvent.click(screen.getByText('Test Group'))
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('shows content when isOpen is true', () => {
    render(
      <AccordionGroup title="Test Group" isOpen={true} onToggle={vi.fn()}>
        <div>Content</div>
      </AccordionGroup>
    )
    expect(screen.getByText('Content')).toBeInTheDocument()
  })

  it('hides content when isOpen is false', () => {
    render(
      <AccordionGroup title="Test Group" isOpen={false} onToggle={vi.fn()}>
        <div>Content</div>
      </AccordionGroup>
    )
    const collapse = document.getElementById('collapse-Test Group')
    expect(collapse).toHaveAttribute('inert')
  })

  it('keeps the controls of a group collapsed after opening out of the tab order', () => {
    const group = (isOpen: boolean) => (
      <AccordionGroup title="Test Group" isOpen={isOpen} onToggle={vi.fn()}>
        <input type="checkbox" aria-label="Alpha" />
      </AccordionGroup>
    )
    const { rerender } = render(group(true))
    const checkbox = screen.getByRole('checkbox', { name: 'Alpha' })
    expect(checkbox.closest('[inert]')).toBeNull()

    rerender(group(false))
    // Still mounted (opened once), but unreachable while collapsed.
    expect(checkbox).toBeInTheDocument()
    expect(checkbox.closest('[inert]')).not.toBeNull()
  })

  describe('header', () => {
    const renderGroup = (props: Partial<ComponentProps<typeof AccordionGroup>>) =>
      render(
        <AccordionGroup title="Box Set" isOpen={false} onToggle={vi.fn()} {...props}>
          <div>Content</div>
        </AccordionGroup>
      )
    const toggle = () => screen.getByRole('button', { name: 'Box Set' })

    it('is named by its title and described by its size', () => {
      renderGroup({ count: { selected: 0, total: 21 } })
      expect(toggle()).toHaveAccessibleDescription('21')
    })

    it('says how many are ticked', () => {
      renderGroup({ count: { selected: 4, total: 21 } })
      expect(toggle()).toHaveAccessibleDescription('4 of 21')
    })

    it('offers to deselect only a group that is all ticked', () => {
      const onSelectGroup = vi.fn()
      const { unmount } = renderGroup({ onSelectGroup, count: { selected: 20, total: 21 } })
      expect(screen.getByRole('button', { name: 'Select group' })).toBeInTheDocument()
      unmount()

      renderGroup({ onSelectGroup, count: { selected: 21, total: 21 } })
      expect(screen.getByRole('button', { name: 'Deselect group' })).toBeInTheDocument()
    })

    it('shows symbols, as decoration, only while folded', () => {
      const symbols = ['data:image/svg+xml,a', 'data:image/svg+xml,b']
      const { container, unmount } = renderGroup({ symbols })
      expect(container.querySelectorAll('img')).toHaveLength(2)
      expect(screen.queryByRole('img')).not.toBeInTheDocument()
      unmount()

      expect(renderGroup({ symbols, isOpen: true }).container.querySelector('img')).toBeNull()
    })
  })
})
