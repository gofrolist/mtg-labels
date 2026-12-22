interface HiddenSetsNoticeProps {
  count: number
  onDeselect: () => void
}

/** Says that selected sets the filters hide will still print, and offers to deselect them. */
export function HiddenSetsNotice({ count, onDeselect }: HiddenSetsNoticeProps) {
  return (
    <div className="card mb-4 flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
      <p role="status">
        {count === 1
          ? '1 selected set is hidden by your filters but will still print.'
          : `${count} selected sets are hidden by your filters but will still print.`}
      </p>
      <button type="button" onClick={onDeselect} className="btn">
        {count === 1 ? 'Deselect it' : 'Deselect them'}
      </button>
    </div>
  )
}
