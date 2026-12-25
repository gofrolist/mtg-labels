import { useState, type ReactNode } from 'react'
import { ChevronIcon } from '../icons'

interface AccordionGroupProps {
  /** Ends the DOM ids of the heading and content; the title by default. */
  id?: string
  title: string
  isOpen: boolean
  onToggle: () => void
  onSelectGroup?: () => void
  isGroupSelected?: boolean
  children: ReactNode
}

// Not memoized: every caller passes a fresh onToggle and children each render.
export function AccordionGroup({
  title,
  id = title,
  isOpen,
  onToggle,
  onSelectGroup,
  isGroupSelected,
  children,
}: AccordionGroupProps) {
  const [hasBeenOpened, setHasBeenOpened] = useState(isOpen)
  if (isOpen && !hasBeenOpened) setHasBeenOpened(true)
  const headingId = `heading-${id}`
  const collapseId = `collapse-${id}`

  return (
    <div className="border border-mtg-border rounded-lg overflow-hidden">
      {/* Heading row: toggle button + Select Group */}
      <div id={headingId} className="flex justify-between items-center w-full bg-mtg-section-bg">
        <button
          type="button"
          onClick={onToggle}
          className="flex items-center min-w-0 flex-1 pl-4 pr-2 py-2 bg-transparent border-0 cursor-pointer text-mtg-text focus:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent-text focus-visible:ring-inset"
          aria-expanded={isOpen}
          aria-controls={collapseId}
        >
          <span className="font-medium truncate">{title}</span>
          <ChevronIcon open={isOpen} size={14} className="mx-2 shrink-0" />
        </button>

        {onSelectGroup && (
          <button type="button" onClick={onSelectGroup} className="btn mr-2 shrink-0">
            {isGroupSelected ? 'Deselect Group' : 'Select Group'}
          </button>
        )}
      </div>

      {/* Collapsible content */}
      <div
        id={collapseId}
        className="disclosure"
        // Content stays mounted once opened, so a collapsed group needs inert
        // (not just aria-hidden) to keep its checkboxes out of the tab order.
        inert={!isOpen}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="px-4 py-2 bg-mtg-card-bg border-t border-mtg-border">
            {hasBeenOpened ? children : null}
          </div>
        </div>
      </div>
    </div>
  )
}
