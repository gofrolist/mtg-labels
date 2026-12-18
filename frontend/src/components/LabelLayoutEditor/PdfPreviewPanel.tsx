import { useEffect, useState } from 'react'
import { generatePDF, type GeneratePDFOptions } from '../../api/client'
import { ErrorDisplay } from '../ErrorDisplay'
import { editorButtonClass } from './controls'

type Preview =
  { status: 'loading' } | { status: 'ready'; url: string } | { status: 'error'; message: string }

interface PdfPreviewPanelProps {
  /** Built once per preview: a new object fetches again. */
  request: GeneratePDFOptions
  onClose: () => void
}

/** The sample label as the backend prints it, with the draft layout. */
export function PdfPreviewPanel({ request, onClose }: PdfPreviewPanelProps) {
  // Keyed by request: a result for an older request counts as loading.
  const [result, setResult] = useState<{ request: GeneratePDFOptions; preview: Preview } | null>(
    null
  )
  const preview: Preview =
    result && result.request === request ? result.preview : { status: 'loading' }

  useEffect(() => {
    let live = true
    let url: string | null = null
    void generatePDF(request).then(
      blob => {
        if (!live) return
        url = URL.createObjectURL(blob)
        setResult({ request, preview: { status: 'ready', url } })
      },
      (error: unknown) => {
        if (live) {
          setResult({
            request,
            preview: {
              status: 'error',
              message: error instanceof Error ? error.message : String(error),
            },
          })
        }
      }
    )
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [request])

  return (
    <section aria-label="PDF preview" className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm text-mtg-text">
          The sample label as the PDF prints it (first position on the sheet)
        </h3>
        <div className="flex gap-2">
          {preview.status === 'ready' && (
            <a
              href={preview.url}
              download="label-preview.pdf"
              className={`${editorButtonClass} inline-flex items-center`}
            >
              Download
            </a>
          )}
          <button type="button" onClick={onClose} className={editorButtonClass}>
            Back to editor
          </button>
        </div>
      </div>
      {preview.status === 'loading' && (
        <p role="status" className="text-sm text-mtg-text-muted">
          Generating PDF…
        </p>
      )}
      {preview.status === 'error' && <ErrorDisplay message={preview.message} />}
      {preview.status === 'ready' && (
        <iframe
          title="PDF preview"
          src={preview.url}
          className="min-h-[360px] w-full flex-1 rounded border border-mtg-border bg-white"
        />
      )}
    </section>
  )
}
