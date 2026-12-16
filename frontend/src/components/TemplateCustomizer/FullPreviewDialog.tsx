import { useId } from 'react'
import type { CustomTemplateDimensions } from '../../types'
import { useModalDialog } from '../../hooks/useModalDialog'
import { ModalFrame } from '../Modal/ModalFrame'
import { PagePreview } from './PagePreview'

interface FullPreviewDialogProps {
  template: CustomTemplateDimensions
  placeholders: number
  totalLabels: number
  onClose: () => void
}

/** The enlarged page preview. Mount only while open (useModalDialog runs on mount). */
export function FullPreviewDialog({
  template,
  placeholders,
  totalLabels,
  onClose,
}: FullPreviewDialogProps) {
  const { dialogRef, initialFocusRef } = useModalDialog<HTMLButtonElement>(onClose)
  const titleId = useId()

  return (
    <ModalFrame
      dialogRef={dialogRef}
      onClose={onClose}
      labelledBy={titleId}
      backdropClassName="bg-black/70"
      panelClassName="bg-mtg-bg p-6 rounded-lg shadow-xl"
    >
      <div className="flex justify-between items-center mb-4">
        <h2 id={titleId} className="text-sm font-normal text-mtg-text">
          Page preview: {totalLabels} labels ({template.columns}&times;{template.rows}) &middot;{' '}
          {template.pageWidth}&times;{template.pageHeight} {template.unit}
        </h2>
        <button
          ref={initialFocusRef}
          type="button"
          onClick={onClose}
          className="text-mtg-text-muted hover:text-mtg-text transition-colors"
        >
          Close
        </button>
      </div>
      <PagePreview template={template} fullscreen placeholders={placeholders} />
    </ModalFrame>
  )
}
