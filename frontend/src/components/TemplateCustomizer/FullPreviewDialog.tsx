import { useId } from 'react'
import type { CustomTemplateDimensions } from '../../types'
import { useModalDialog } from '../../hooks/useModalDialog'
import { CloseIconButton, ModalFrame } from '../Modal/ModalFrame'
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
      panelClassName="modal-panel bg-mtg-bg p-6 rounded-lg shadow-xl"
    >
      <div className="flex justify-between items-center mb-4">
        <h2 id={titleId} className="text-sm font-normal text-mtg-text">
          Page preview: {totalLabels} labels ({template.columns}&times;{template.rows}) &middot;{' '}
          {template.pageWidth}&times;{template.pageHeight} {template.unit}
        </h2>
        <CloseIconButton onClick={onClose} buttonRef={initialFocusRef} />
      </div>
      <PagePreview template={template} fullscreen placeholders={placeholders} />
    </ModalFrame>
  )
}
