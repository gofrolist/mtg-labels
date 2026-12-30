import { useId, useState, type ReactNode } from 'react'
import { ChevronIcon } from '../icons'

interface AccordionGroupProps {
  /** Ends the DOM ids of the heading and content; the title by default. */
  id?: string
  title: string
  isOpen: boolean
  onToggle: () => void
  onSelectGroup?: () => void
  /** How many of its items are ticked, and how many it lists. */
  count?: { selected: number; total: number }
  children: ReactNode
}

// Not memoized: every caller passes a fresh onToggle and children each render.
export function AccordionGroup({
  title,
  id = title,
  isOpen,
  onToggle,
  onSelectGroup,
  count,
  children,
}: AccordionGroupProps) {
  const [hasBeenOpened, setHasBeenOpened] = useState(isOpen)
  if (isOpen && !hasBeenOpened) setHasBeenOpened(true)
  // For the names below: a group's name can hold spaces, which `aria-labelledby` splits on.
  const labelId = useId()
  const headingId = `heading-${id}`
  const collapseId = `collapse-${id}`

  return (
    <div className="card overflow-hidden p-0">
      {/* Heading row: toggle button + Select group */}
      <div id={headingId} className="flex min-h-[44px] items-center">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 cursor-pointer self-stretch items-center gap-3 border-0 bg-transparent py-2 pr-2 pl-4 text-mtg-text hover:bg-mtg-hover-bg focus:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent-text focus-visible:ring-inset"
          aria-expanded={isOpen}
          aria-controls={collapseId}
          // Its name is the title alone; the count comes after it, as a description.
          aria-labelledby={`${labelId}-title`}
          aria-describedby={count && `${labelId}-count`}
        >
          <ChevronIcon open={isOpen} size={14} className="shrink-0 text-mtg-text-muted" />
          <span id={`${labelId}-title`} className="group-title truncate">
            {title}
          </span>
          {/* A narrow screen has room only for the name. Hidden, the count still describes the button. */}
          {count && (
            <span
              id={`${labelId}-count`}
              className={`hidden shrink-0 text-sm tabular-nums sm:inline ${
                count.selected > 0 ? 'font-semibold text-mtg-accent-text' : 'text-mtg-text-muted'
              }`}
            >
              {count.selected > 0 ? `${count.selected} of ${count.total}` : count.total}
            </span>
          )}
        </button>

        {onSelectGroup && (
          <button
            type="button"
            onClick={onSelectGroup}
            data-track="select-group"
            className="btn btn-quiet mr-2 shrink-0"
          >
            {count && count.selected === count.total ? 'Deselect group' : 'Select group'}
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
          <div className="px-4 py-2 border-t border-mtg-border">
            {hasBeenOpened ? children : null}
          </div>
        </div>
      </div>
    </div>
  )
}
