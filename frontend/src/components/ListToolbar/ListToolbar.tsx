import type { ViewMode } from '../../types'
import { ViewToggle } from '../ViewToggle/ViewToggle'

interface ListToolbarProps {
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  labelCount: number
  pageCount: number
  /** During a search, how many items match, e.g. "3 sets". */
  matches?: string
  /** The Select All / Deselect All button; the Matrix tab has none. */
  selectAll?: { hidden: boolean; allSelected: boolean; onClick: () => void }
}

const plural = (n: number, noun: string) => `${n} ${n === 1 ? noun : `${noun}s`}`

/** The row above the list: tab switcher, label/page counter, Select All. */
export function ListToolbar({
  viewMode,
  onViewModeChange,
  labelCount,
  pageCount,
  matches,
  selectAll,
}: ListToolbarProps) {
  return (
    <div className="flex items-center justify-between mb-4 min-h-9 flex-wrap gap-2">
      <div className="flex items-center gap-4">
        <ViewToggle viewMode={viewMode} onChange={onViewModeChange} />
        <span className="text-sm text-mtg-text-muted">
          {plural(labelCount, 'label')} / {plural(pageCount, 'page')}
          {matches && <span className="ml-2">({matches} found)</span>}
        </span>
      </div>
      {selectAll && (
        <button
          onClick={selectAll.onClick}
          className={`h-9 px-3 py-0 flex items-center border border-mtg-border rounded hover:bg-mtg-hover-bg transition-colors text-sm focus-visible:ring-2 focus-visible:ring-mtg-accent ${selectAll.hidden ? 'invisible' : ''}`}
        >
          {selectAll.allSelected ? 'Deselect All' : 'Select All'}
        </button>
      )}
    </div>
  )
}
