export function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-3 py-4" role="status" aria-label="Loading sets…">
      {Array.from({ length: 3 }).map((_, groupIdx) => (
        <div key={groupIdx} className="card overflow-hidden p-0">
          <div className="flex min-h-[44px] items-center px-4">
            <div className="h-5 w-32 skeleton" />
          </div>
          <div className="px-4 py-2 border-t border-mtg-border">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-1">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="flex items-center gap-2 min-h-8 px-1 py-0.5">
                  <div className="w-4 h-4 skeleton shrink-0" />
                  <div className="w-5 h-5 skeleton shrink-0" />
                  <div className="h-4 flex-1 skeleton" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
