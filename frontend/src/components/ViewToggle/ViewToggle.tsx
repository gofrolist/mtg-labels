import type { ReactNode } from 'react'
import type { ViewMode } from '../../types'
import { StrokeIcon } from '../icons'

interface ViewToggleProps {
  viewMode: ViewMode
  onChange: (mode: ViewMode) => void
}

const TABS: readonly { mode: ViewMode; label: string; icon: ReactNode }[] = [
  {
    mode: 'sets',
    label: 'Sets',
    icon: (
      <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
    ),
  },
  {
    mode: 'types',
    label: 'Types',
    icon: (
      <>
        <rect width="7" height="7" x="3" y="3" rx="1" />
        <rect width="7" height="7" x="14" y="3" rx="1" />
        <rect width="7" height="7" x="14" y="14" rx="1" />
        <rect width="7" height="7" x="3" y="14" rx="1" />
      </>
    ),
  },
  {
    mode: 'matrix',
    label: 'Matrix',
    icon: (
      <>
        <rect width="18" height="18" x="3" y="3" rx="2" />
        <path d="M3 9h18" />
        <path d="M9 9v12" />
      </>
    ),
  },
]

export function ViewToggle({ viewMode, onChange }: ViewToggleProps) {
  return (
    <div className="inline-flex rounded-lg border border-mtg-border bg-mtg-card-bg p-0.5">
      {TABS.map(({ mode, label, icon }) => (
        <button
          key={mode}
          type="button"
          onClick={() => onChange(mode)}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-colors ${
            viewMode === mode
              ? 'bg-mtg-hover-bg text-mtg-text'
              : 'text-mtg-text-muted hover:text-mtg-text'
          }`}
          aria-pressed={viewMode === mode}
        >
          <StrokeIcon>{icon}</StrokeIcon>
          {label}
        </button>
      ))}
    </div>
  )
}
