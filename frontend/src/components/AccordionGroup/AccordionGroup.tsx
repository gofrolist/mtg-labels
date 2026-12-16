import { useState, type ReactNode } from 'react'
import { ChevronIcon } from '../icons'

interface AccordionGroupProps {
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
  isOpen,
  onToggle,
  onSelectGroup,
  isGroupSelected,
  children,
}: AccordionGroupProps) {
  const [hasBeenOpened, setHasBeenOpened] = useState(isOpen)
  if (isOpen && !hasBeenOpened) setHasBeenOpened(true)
  const headingId = `heading-${title}`
  const collapseId = `collapse-${title}`

  return (
    <div className="border border-mtg-border rounded-lg overflow-hidden">
      {/* Heading row: toggle button + Select Group */}
      <div id={headingId} className="flex justify-between items-center w-full bg-mtg-section-bg">
        <button
          type="button"
          onClick={onToggle}
          className="flex items-center min-w-0 flex-1 pl-4 pr-2 py-2 bg-transparent border-0 cursor-pointer text-mtg-text focus:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent focus-visible:ring-inset"
          aria-expanded={isOpen}
          aria-controls={collapseId}
        >
          <span className="font-medium truncate">{title}</span>
          <ChevronIcon open={isOpen} size={14} className="mx-2 shrink-0" />
        </button>

        {onSelectGroup && (
          <button
            type="button"
            onClick={onSelectGroup}
            className="h-9 mr-2 px-3 py-0 flex items-center text-sm border border-mtg-border rounded-lg hover:bg-mtg-hover-bg transition-colors shrink-0 focus-visible:ring-2 focus-visible:ring-mtg-accent"
          >
            {isGroupSelected ? 'Deselect Group' : 'Select Group'}
          </button>
        )}
      </div>

      {/* Collapsible content — same grid animation as TemplateCustomizer */}
      <div
        id={collapseId}
        className="grid transition-[grid-template-rows] duration-200 ease-out overflow-hidden"
        style={{ gridTemplateRows: isOpen ? '1fr' : '0fr' }}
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
