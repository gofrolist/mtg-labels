import { StrokeIcon, XIcon } from '../icons'

interface SearchBarProps {
  value: string
  onChange: (value: string) => void
  onClear: () => void
  variant?: 'default' | 'nav'
  className?: string
}

export function SearchBar({
  value,
  onChange,
  onClear,
  variant = 'default',
  className,
}: SearchBarProps) {
  const isNav = variant === 'nav'
  const hasValue = value.length > 0

  return (
    <div className={`relative flex items-center ${className ?? ''}`}>
      <input
        type="text"
        placeholder="Search sets…"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={e => onChange(e.target.value)}
        className={`field w-full pr-9 ${isNav ? 'field-nav' : ''}`}
        aria-label="Search sets"
      />

      {/* Right icon: search when empty, clear X when typing */}
      {hasValue ? (
        <button
          onClick={onClear}
          className={`absolute right-1.5 flex items-center justify-center w-6 h-6 rounded transition-colors ${
            isNav
              ? 'text-white/60 hover:text-white'
              : 'text-mtg-text-muted hover:text-mtg-text hover:bg-mtg-hover-bg'
          }`}
          aria-label="Clear search"
        >
          <XIcon size={14} />
        </button>
      ) : (
        <span
          className={`absolute right-2.5 pointer-events-none ${isNav ? 'text-white/60' : 'text-mtg-text-muted'}`}
          aria-hidden="true"
        >
          <StrokeIcon>
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </StrokeIcon>
        </span>
      )}
    </div>
  )
}
