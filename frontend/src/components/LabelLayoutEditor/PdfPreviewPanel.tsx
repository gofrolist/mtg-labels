import { useEffect, useRef, useState } from 'react'
import { generatePDF, type GeneratePDFOptions } from '../../api/client'
import { ErrorDisplay } from '../ErrorDisplay'
import { ButtonGroup } from './controls'

/** The labels the PDF button prints, or the one label the editor shows. */
export type PreviewScope = 'selection' | 'sample'

/** What can be previewed, at least one of the two. Built once per preview: a new request
 * object is fetched again. */
export interface PreviewViews {
  selection: {
    labelCount: number
    request: GeneratePDFOptions
    /** Why the selection can't be printed; shown in place of its PDF. */
    problem: string | null
  } | null
  sample: GeneratePDFOptions | null
}

type Result = { url: string } | { error: string }

interface PdfPreviewPanelProps {
  views: PreviewViews
  /** The view to show, when both are there. */
  scope: PreviewScope
  onScopeChange: (scope: PreviewScope) => void
  onClose: () => void
}

const SCOPES: readonly { value: PreviewScope; label: string }[] = [
  { value: 'selection', label: 'My labels' },
  { value: 'sample', label: 'This label' },
]

/** The selected labels, or the sample label, as the backend prints them with the draft layout. */
export function PdfPreviewPanel({ views, scope, onScopeChange, onClose }: PdfPreviewPanelProps) {
  const selection = scope === 'selection' || !views.sample ? views.selection : null
  const problem = selection?.problem ?? null
  const request = selection ? selection.request : views.sample
  const result = usePdf(problem === null ? request : null)

  return (
    <section aria-label="PDF preview" className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {views.selection && views.sample && (
            <ButtonGroup
              label="Labels to preview"
              hideLabel
              value={scope}
              options={SCOPES}
              onChange={onScopeChange}
            />
          )}
          <h3 className="text-sm text-mtg-text">
            {selection
              ? `${selection.labelCount.toLocaleString()} selected ${selection.labelCount === 1 ? 'label' : 'labels'} with this layout`
              : 'The label you are editing, first on the sheet'}
          </h3>
        </div>
        <div className="flex gap-2">
          {result && 'url' in result && (
            <a href={result.url} download="label-preview.pdf" className="btn">
              Download
            </a>
          )}
          <button type="button" onClick={onClose} className="btn">
            Back to editor
          </button>
        </div>
      </div>
      {problem !== null ? (
        <ErrorDisplay message={problem} />
      ) : !result ? (
        <p role="status" className="text-sm text-mtg-text-muted">
          Generating PDF…
        </p>
      ) : 'error' in result ? (
        <ErrorDisplay message={result.error} />
      ) : (
        // Keyed: a new `src` on the same frame would add a browser history entry.
        <iframe
          key={result.url}
          title="PDF preview"
          src={result.url}
          className="min-h-[360px] w-full flex-1 rounded border border-mtg-border bg-white"
        />
      )}
    </section>
  )
}

/**
 * The PDF for `request`, or null while it is generated. Each request is sent once and its PDF
 * kept until unmount: the backend limits PDFs per minute, so switching back and forth must not
 * use them up. Only a failed request is sent again, when it is switched back to.
 */
function usePdf(request: GeneratePDFOptions | null): Result | null {
  const [results, setResults] = useState<ReadonlyMap<GeneratePDFOptions, Result>>(new Map())
  const sent = useRef(new Set<GeneratePDFOptions>())
  const urls = useRef<string[]>([])
  const mounted = useRef(false)
  // Switching to a failed request sends it again: drop its old error, so it shows as loading.
  const [lastRequest, setLastRequest] = useState(request)
  if (request !== lastRequest) {
    setLastRequest(request)
    const previous = request && results.get(request)
    if (previous && 'error' in previous) {
      const kept = new Map(results)
      kept.delete(request)
      setResults(kept)
    }
  }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      for (const url of urls.current) URL.revokeObjectURL(url)
      urls.current = []
    }
  }, [])

  useEffect(() => {
    if (!request || sent.current.has(request)) return
    sent.current.add(request)
    const show = (result: Result) => setResults(current => new Map(current).set(request, result))
    void generatePDF(request).then(
      blob => {
        if (!mounted.current) return
        const url = URL.createObjectURL(blob)
        urls.current.push(url)
        show({ url })
      },
      (error: unknown) => {
        sent.current.delete(request)
        if (mounted.current) show({ error: error instanceof Error ? error.message : String(error) })
      }
    )
  }, [request])

  return (request && results.get(request)) ?? null
}
