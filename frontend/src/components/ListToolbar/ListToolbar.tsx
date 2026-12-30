import { SET_SORTS, type SetSort } from '../../constants/setSorts'
import type { ViewMode } from '../../types'
import { ViewToggle } from '../ViewToggle/ViewToggle'

interface ListToolbarProps {
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  labelCount: number
  pageCount: number
  /** During a search, how many items match, e.g. "3 sets". */
  matches?: string
  /** The order of the sets; only the Sets tab offers it. */
  sort?: { value: SetSort; onChange: (sort: SetSort) => void }
  /** The Select all / Deselect all button; the Matrix tab has none. */
  selectAll?: { hidden: boolean; allSelected: boolean; onClick: () => void }
}

/** "5 labels", with the number standing out. */
function Count({ n, noun }: { n: number; noun: string }) {
  return (
    <>
      <strong className="text-base font-semibold tabular-nums text-mtg-text">{n}</strong>{' '}
      {n === 1 ? noun : `${noun}s`}
    </>
  )
}

/** The row above the list: tab switcher, label/page counter, sort order, Select all. */
export function ListToolbar({
  viewMode,
  onViewModeChange,
  labelCount,
  pageCount,
  matches,
  sort,
  selectAll,
}: ListToolbarProps) {
  return (
    <div className="flex items-center justify-between mb-4 min-h-9 flex-wrap gap-2">
      <div className="flex items-center gap-4">
        <ViewToggle viewMode={viewMode} onChange={onViewModeChange} />
        <span className="text-sm text-mtg-text-muted">
          <Count n={labelCount} noun="label" /> on <Count n={pageCount} noun="page" />
          {matches && <span className="ml-2">({matches} found)</span>}
        </span>
      </div>
      <div className="flex items-center gap-2">
        {sort && (
          <select
            aria-label="Sort sets"
            title="Labels print in this order within each set type"
            className="field"
            value={sort.value}
            onChange={e => sort.onChange(e.target.value as SetSort)}
          >
            {SET_SORTS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        )}
        {selectAll && (
          <button
            onClick={selectAll.onClick}
            data-track={selectAll.allSelected ? 'deselect-all' : 'select-all'}
            className={`btn ${selectAll.hidden ? 'invisible' : ''}`}
          >
            {selectAll.allSelected ? 'Deselect all' : 'Select all'}
          </button>
        )}
      </div>
    </div>
  )
}
