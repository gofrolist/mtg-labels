import type { ReactNode } from 'react'
import { StrokeIcon } from '../icons'

interface SettingsCardProps {
  /** The paths of a 24×24 stroke icon, drawn in the accent colour beside the title. */
  icon?: ReactNode
  title: string
  children: ReactNode
}

/** One titled box of template settings (page size, margins, set filters). */
export function SettingsCard({ icon, title, children }: SettingsCardProps) {
  return (
    <div className="card">
      <h3 className="card-title mb-3">
        {icon && (
          <StrokeIcon size={14} className="text-mtg-accent-text shrink-0">
            {icon}
          </StrokeIcon>
        )}
        {title}
      </h3>
      {children}
    </div>
  )
}
