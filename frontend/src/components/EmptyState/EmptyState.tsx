import type { ReactNode } from 'react'

const ICONS = {
  search: (
    <>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </>
  ),
  filter: <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />,
}

interface EmptyStateProps {
  icon: keyof typeof ICONS
  title: string
  message: ReactNode
  /** The recovery action, e.g. clearing the search or resetting the filter. */
  action: ReactNode
  onAction: () => void
}

/** Centered "nothing to show" message with an icon and one recovery button. */
export function EmptyState({ icon, title, message, action, onAction }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="48"
        height="48"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-mtg-text-muted mb-4"
        aria-hidden="true"
      >
        {ICONS[icon]}
      </svg>
      <p className="text-lg font-medium text-mtg-text mb-1">{title}</p>
      <p className="text-sm text-mtg-text-muted mb-4">{message}</p>
      <button
        onClick={onAction}
        className="h-9 px-4 py-0 flex items-center gap-2 text-sm border border-mtg-border rounded hover:bg-mtg-hover-bg transition-colors"
      >
        {action}
      </button>
    </div>
  )
}

/** "No results" for a search, with a button that clears it. */
export function NoSearchResults({
  noun,
  query,
  onClear,
}: {
  noun: string
  query: string
  onClear: () => void
}) {
  return (
    <EmptyState
      icon="search"
      title={`No ${noun} found`}
      message={<>No results for &ldquo;{query}&rdquo;</>}
      onAction={onClear}
      action={
        <>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
          Clear search
        </>
      }
    />
  )
}
