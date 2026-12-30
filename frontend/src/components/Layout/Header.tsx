import { useState, Suspense, type ReactNode } from 'react'
import { GAME } from '@game'
import { ThemeToggle } from '../ThemeToggle/ThemeToggle'
import { SearchBar } from '../SearchBar/SearchBar'
import { NavButton } from './NavButton'
import { ChevronIcon, StrokeIcon, XIcon } from '../icons'
import { SET_FILTER_PANEL_ID } from '../../constants/setFilterDefaults'
import { lazyPanel } from '../../utils/chunkReload'

const FeedbackModal = lazyPanel(() =>
  import('../FeedbackModal').then(m => ({ default: m.FeedbackModal }))
)

interface HeaderProps {
  searchQuery: string
  onSearchChange: (value: string) => void
  templateCustomizerOpen: boolean
  onTemplateToggle: () => void
  templateBadgeLabel?: string
  setFilterOpen: boolean
  onSetFilterToggle: () => void
  setFilterModified: boolean
  /** The download button, always visible at the right end of the bar. */
  downloadButton: ReactNode
}

export function Header({
  searchQuery,
  onSearchChange,
  templateCustomizerOpen,
  onTemplateToggle,
  templateBadgeLabel,
  setFilterOpen,
  onSetFilterToggle,
  setFilterModified,
  downloadButton,
}: HeaderProps) {
  const [navMenuOpen, setNavMenuOpen] = useState(false)
  const [showFeedbackModal, setShowFeedbackModal] = useState(false)

  const openFeedback = () => {
    setNavMenuOpen(false)
    setShowFeedbackModal(true)
  }

  // Shown in the bar on wide screens and in the hamburger menu on narrow ones.
  const navButtons = [
    <NavButton
      key="template"
      data-track="template"
      onClick={onTemplateToggle}
      aria-expanded={templateCustomizerOpen}
      icon={
        <ChevronIcon
          open={templateCustomizerOpen}
          size={14}
          className="shrink-0 pointer-events-none"
        />
      }
      label="Template"
      badge={templateBadgeLabel}
    />,
    <NavButton
      key="filters"
      data-track="filters"
      onClick={onSetFilterToggle}
      aria-expanded={setFilterOpen}
      aria-controls={SET_FILTER_PANEL_ID}
      icon={
        <StrokeIcon
          size={14}
          className={`shrink-0 pointer-events-none transition-transform duration-200 ease-out ${setFilterOpen ? 'rotate-90' : ''}`}
        >
          <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />
        </StrokeIcon>
      }
      label="Filters"
      badge={setFilterModified && 'custom'}
    />,
    <NavButton
      key="feedback"
      data-track="feedback"
      onClick={openFeedback}
      aria-haspopup="dialog"
      aria-expanded={showFeedbackModal}
      title="Send feedback"
      icon={
        <StrokeIcon size={14} className="shrink-0 pointer-events-none">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M12 8v4" />
          <path d="M12 16h.01" />
        </StrokeIcon>
      }
      label="Feedback"
    />,
  ]

  return (
    <>
      <nav className="sticky top-0 z-50 bg-mtg-nav text-white shadow-lg">
        {/* From lg the bar stays on one line: the search box gives way when a button grows.
            Only the download button's error message may wrap it. */}
        <div className="container mx-auto px-4 py-2 flex flex-wrap lg:not-has-[[role=alert]]:flex-nowrap items-center justify-between gap-x-1 sm:gap-x-2 gap-y-2 min-h-[40px]">
          <div className="flex items-center gap-2 min-w-0 min-h-[40px]">
            <a href="#" className="navbar-brand fw-bold text-2xl text-mtg-accent shrink-0">
              {GAME.siteName}
            </a>
            <ThemeToggle />
            <div className="hidden min-[640px]:block min-w-0">
              <SearchBar
                value={searchQuery}
                onChange={onSearchChange}
                onClear={() => onSearchChange('')}
                variant="nav"
              />
            </div>
          </div>

          {/* Shrinks only for the download button's error message, so that its text wraps. */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0 has-[[role=alert]]:shrink min-h-[40px]">
            {navButtons.map(button => (
              <div key={button.key} className="hidden lg:block">
                {button}
              </div>
            ))}

            <button
              type="button"
              onClick={() => {
                if (navMenuOpen && templateCustomizerOpen) onTemplateToggle()
                if (navMenuOpen && setFilterOpen) onSetFilterToggle()
                setNavMenuOpen(o => !o)
              }}
              className="btn btn-nav w-9 px-0 lg:hidden"
              aria-label="Toggle menu"
              aria-expanded={navMenuOpen}
            >
              {navMenuOpen ? (
                <XIcon />
              ) : (
                <span className="flex flex-col gap-1">
                  <span className="block w-4 h-0.5 bg-current" />
                  <span className="block w-4 h-0.5 bg-current" />
                  <span className="block w-4 h-0.5 bg-current" />
                </span>
              )}
            </button>

            {downloadButton}
          </div>

          {/* Hamburger menu panel */}
          <div
            className="disclosure w-full lg:hidden"
            // Collapsed to zero height but still in the DOM: inert keeps its
            // search box and buttons out of the tab order and accessibility tree.
            inert={!navMenuOpen}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="flex flex-col gap-2 py-2 border-t border-white/20 mt-1">
                <div className="min-[640px]:hidden w-full">
                  <SearchBar
                    value={searchQuery}
                    onChange={onSearchChange}
                    onClear={() => onSearchChange('')}
                    variant="nav"
                    className="w-full min-w-0"
                  />
                </div>
                {navButtons.map(button => (
                  <div
                    key={button.key}
                    className="w-full min-w-0 [&_button]:w-full [&_button]:justify-start"
                  >
                    {button}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </nav>

      {showFeedbackModal && (
        <Suspense fallback={null}>
          <FeedbackModal onClose={() => setShowFeedbackModal(false)} />
        </Suspense>
      )}
    </>
  )
}
