import type { ReactNode } from 'react'

interface SettingsCardProps {
  /** The paths of a 24×24 stroke icon, drawn in the accent colour beside the title. */
  icon: ReactNode
  title: string
  children: ReactNode
}

/** One titled box of template settings (page size, margins, grid, label size). */
export function SettingsCard({ icon, title, children }: SettingsCardProps) {
  return (
    <div className="rounded-lg border border-mtg-border bg-mtg-section-bg p-4">
      <h3 className="font-semibold text-mtg-text mb-3 flex items-center gap-2 text-sm">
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
          className="text-mtg-accent shrink-0"
          aria-hidden="true"
        >
          {icon}
        </svg>{' '}
        {title}
      </h3>
      {children}
    </div>
  )
}
