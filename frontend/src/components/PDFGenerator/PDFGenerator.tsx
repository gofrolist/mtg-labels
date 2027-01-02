import { useState } from 'react'
import { createPortal } from 'react-dom'
import { GAME } from '@game'
import { ApiError, generatePDF } from '../../api/client'
import { useDonatePrompt } from '../../hooks/useDonatePrompt'
import { track, type PdfProperties } from '../../utils/analytics'
import { printJob, type PrintInputs } from '../../utils/printJob'
import { CARD_DIVIDER_ID, type LabelLayout } from '../../types/labelLayout'
import { ErrorDisplay } from '../ErrorDisplay'

/** How long a finished PDF waits for the donate modal before downloading anyway. */
const DONATE_MODAL_WAIT_MS = 1000

interface PDFGeneratorProps extends PrintInputs {
  /** The layout labels print with; null or absent prints Classic. */
  labelLayout?: LabelLayout | null
  /** How many selected sets have a name the user gave them, for the statistics. */
  renamedSetCount?: number
}

export function PDFGenerator({
  labelLayout = null,
  renamedSetCount = 0,
  ...inputs
}: PDFGeneratorProps) {
  const [loading, setLoading] = useState(false)
  // After a successful download, ask for a donation.
  const { DonateModal, ...donatePrompt } = useDonatePrompt()
  // An error belongs to the inputs it was raised for (see `inputsKey` below):
  // once the selection, template or placeholders change, it no longer applies.
  const [failure, setFailure] = useState<{ message: string; inputsKey: string } | null>(null)

  const { request, problem, labelCount } = printJob(inputs)

  // The kind too: a set list that arrives may change nothing else.
  const inputsKey = JSON.stringify([request, labelLayout, problem?.kind])
  const error = failure?.inputsKey === inputsKey ? failure.message : null

  const handleGenerate = async () => {
    const setError = (message: string | null) =>
      setFailure(message === null ? null : { message, inputsKey })
    if (problem) {
      setError(problem.message)
      return
    }

    setError(null)
    setLoading(true)

    const { viewMode: tab = 'sets', selectedSetIds, selectedTypeIds = [] } = inputs
    const statistics: PdfProperties = {
      tab,
      label_count: labelCount,
      selected_count: tab === 'types' ? selectedTypeIds.length : selectedSetIds.length,
      template: request.customTemplate ? 'custom' : request.template,
      custom_template: request.customTemplate !== undefined,
      custom_layout: labelLayout !== null && labelLayout.id !== CARD_DIVIDER_ID,
      renamed_set_count: tab === 'types' ? 0 : renamedSetCount,
      custom_quantity: inputs.useCustomQuantity,
      crop_marks: request.cropMarks ?? false,
      letter_count: request.letters?.length ?? 0,
      divider_type_count: request.dividerTypes?.length ?? 0,
      rarity_count: request.rarities?.length ?? 0,
    }

    // Load the donate modal while the PDF is generated: once the download starts, a
    // mobile browser may leave the page and cancel it. Without it, just skip the modal.
    const showDonateModal = donatePrompt.prepare()

    try {
      const blob = await generatePDF({ ...request, labelLayout })
      track('pdf_generated', statistics)

      // A slow modal must not hold up the PDF; it then shows once it has loaded.
      await Promise.race([
        showDonateModal(),
        new Promise(resolve => setTimeout(resolve, DONATE_MODAL_WAIT_MS)),
      ])

      // Delay download so the donate modal renders before mobile navigates away
      const url = URL.createObjectURL(blob)
      setTimeout(() => {
        const link = document.createElement('a')
        link.href = url
        link.download = GAME.pdfFileName
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        // Delay revoke so mobile browser can finish opening the file
        setTimeout(() => URL.revokeObjectURL(url), 5000)
      }, 300)
    } catch (err) {
      track('pdf_failed', { ...statistics, status: err instanceof ApiError ? err.status : null })
      setError(err instanceof Error ? err.message : 'Failed to generate PDF. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // Over the label cap or with an invalid custom template, say up front why the button is disabled.
  // An empty selection and bad letters are plain from the page; a bad number of skipped labels, or
  // a set list still loading, is explained on click. This goes before `error`: an invalid template
  // isn't in the request, so an earlier failure can still match `inputsKey`.
  const upFront =
    problem?.kind === 'tooMany' || problem?.kind === 'template' ? problem.message : null
  const displayMessage = upFront ?? error
  const blocked = problem !== null && problem.kind !== 'placeholders' && problem.kind !== 'loading'

  return (
    <>
      {displayMessage && <ErrorDisplay message={displayMessage} />}

      <button
        onClick={handleGenerate}
        disabled={loading || blocked}
        className="btn btn-action px-4"
      >
        {loading ? (
          <>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0 animate-spin"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
            </svg>
            <span>Generating PDF…</span>
          </>
        ) : (
          <>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              fill="currentColor"
              viewBox="0 0 16 16"
              className="shrink-0"
              aria-hidden
            >
              <path d="M14 14V4.5L9.5 0H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2zM9.5 3A1.5 1.5 0 0 0 11 4.5h2V14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1h5.5z" />
              <path d="M4.603 14.087a.8.8 0 0 1-.438-.42c-.195-.388-.13-.776.08-1.102.198-.307.526-.568.897-.787a7.7 7.7 0 0 1 1.482-.645 20 20 0 0 0 1.062-2.227 7.3 7.3 0 0 1-.43-1.295c-.086-.4-.119-.796-.046-1.136.075-.354.274-.672.65-.823.192-.077.4-.12.602-.077a.7.7 0 0 1 .477.365c.088.164.12.356.127.538.007.188-.012.396-.047.614-.084.51-.27 1.134-.52 1.794a11 11 0 0 0 .98 1.686 5.8 5.8 0 0 1 1.334.05c.364.066.734.195.96.465.12.144.193.32.2.518.007.192-.047.382-.138.563a1.04 1.04 0 0 1-.354.416.86.86 0 0 1-.51.138c-.331-.014-.654-.196-.933-.417a5.7 5.7 0 0 1-.911-.95 11.7 11.7 0 0 0-1.997.406 11.3 11.3 0 0 1-1.02 1.51c-.292.35-.609.656-.927.787a.8.8 0 0 1-.58.029m1.379-1.901q-.25.115-.459.238c-.328.194-.541.383-.647.547-.094.145-.096.25-.04.361q.016.032.026.044l.035-.012c.137-.056.355-.235.635-.572a8 8 0 0 0 .45-.606m1.64-1.33a13 13 0 0 1 1.01-.193 12 12 0 0 1-.51-.858 21 21 0 0 1-.5 1.05zm2.446.45q.226.245.435.41c.24.19.407.253.498.256a.1.1 0 0 0 .07-.015.3.3 0 0 0 .094-.125.44.44 0 0 0 .059-.2.1.1 0 0 0-.026-.063c-.052-.062-.2-.152-.518-.209a4 4 0 0 0-.612-.053zM8.078 7.8a7 7 0 0 0 .2-.828q.046-.282.038-.465a.6.6 0 0 0-.032-.198.5.5 0 0 0-.145.04c-.087.035-.158.106-.196.283-.04.192-.03.469.046.822q.036.167.09.346z" />
            </svg>
            {/* In an element of its own: browser translation moves bare text, and React
                then crashes when it swaps the button's content. */}
            <span>PDF</span>
          </>
        )}
      </button>

      {/* Portaled out of the header: it would otherwise inherit the nav's
          text color and sit inside its stacking context. */}
      {DonateModal &&
        createPortal(
          <DonateModal onClose={donatePrompt.close} onDonate={donatePrompt.donated} />,
          document.body
        )}
    </>
  )
}
