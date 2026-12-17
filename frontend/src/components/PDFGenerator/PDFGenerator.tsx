import { useState, lazy, Suspense } from 'react'
import { createPortal } from 'react-dom'
import { generatePDF } from '../../api/client'
import { MAX_LABEL_ITEMS } from '../../constants/limits'
import { presetTemplate } from '../../constants/templates'
import { customTemplateError } from '../../utils/templateValidation'
import { labelsPerPage as labelsPerPageFor } from '../../utils/templateUtils'
import type { AlphabetSelection, CustomTemplateDimensions, Rarity, ViewMode } from '../../types'
import { countDividersPerSet, countLabelItems, expandByQuantity } from '../../utils/labelCount'
import { parseLetterSpec, resolveLetters } from '../../utils/letters'
import { customTemplateToBackendFormat } from '../../utils/unitConversion'
import type { LabelLayout } from '../../types/labelLayout'
import { ErrorDisplay } from '../ErrorDisplay'

const DonateModal = lazy(() => import('../DonateModal').then(m => ({ default: m.DonateModal })))

interface PDFGeneratorProps {
  selectedSetIds: string[]
  selectedTypeIds?: string[]
  viewMode?: ViewMode
  quantities: Record<string, number>
  useCustomQuantity: boolean
  templateId: string | null
  placeholders: number
  customTemplate?: CustomTemplateDimensions | null
  useCustomTemplate?: boolean
  alphabet?: AlphabetSelection
  rarities?: Rarity[]
  cropMarks?: boolean
  /** The layout labels print with; null or absent prints Classic. */
  labelLayout?: LabelLayout | null
}

export function PDFGenerator({
  selectedSetIds,
  selectedTypeIds = [],
  viewMode = 'sets',
  quantities,
  useCustomQuantity,
  templateId,
  placeholders,
  customTemplate,
  useCustomTemplate,
  alphabet = { mode: 'off', customInput: '' },
  rarities = [],
  cropMarks = false,
  labelLayout = null,
}: PDFGeneratorProps) {
  const [loading, setLoading] = useState(false)
  // After a successful download, ask for a donation.
  const [showDonateModal, setShowDonateModal] = useState(false)
  // An error belongs to the inputs it was raised for (see `inputsKey` below):
  // once the selection, template or placeholders change, it no longer applies.
  const [failure, setFailure] = useState<{ message: string; inputsKey: string } | null>(null)

  // The matrix view prints set labels, so it posts the sets view mode with the
  // divider axes attached — the rarities and letters chosen there and the
  // types chosen in the Types tab. Those axes are ignored everywhere else, and an invalid
  // custom letter spec must not block the other two views.
  const isMatrix = viewMode === 'matrix'
  const alphabetInvalid =
    isMatrix && alphabet.mode === 'custom' && !parseLetterSpec(alphabet.customInput).ok
  const letters = isMatrix ? resolveLetters(alphabet) : []
  const dividerTypes = isMatrix ? selectedTypeIds : []
  const dividerRarities = isMatrix ? rarities : []

  // Mirror the backend cap up front: one label per set, or per set x rarity x
  // divider letter x divider type. Going over would 400, so block and explain instead
  // of failing late.
  const selectedIds = viewMode === 'types' ? selectedTypeIds : selectedSetIds
  const labelItemCount = countLabelItems(
    selectedIds,
    quantities,
    useCustomQuantity,
    isMatrix ? countDividersPerSet(letters.length, dividerTypes.length, dividerRarities.length) : 0
  )
  const overLimit = labelItemCount > MAX_LABEL_ITEMS
  const overLimitMessage = overLimit
    ? `This selection makes ${labelItemCount.toLocaleString()} labels, over the ${MAX_LABEL_ITEMS} maximum. ` +
      `Reduce the number of ${
        isMatrix
          ? 'sets, rarities, types or divider letters'
          : viewMode === 'sets'
            ? 'sets'
            : 'types'
      }.`
    : null

  // A custom template the backend would reject: say why up front instead of
  // posting it and showing the 400.
  const templateError =
    useCustomTemplate && customTemplate ? customTemplateError(customTemplate) : null
  const templateMessage = templateError ? `Custom template: ${templateError}` : null

  const inputsKey = JSON.stringify([
    viewMode,
    selectedIds,
    useCustomQuantity ? quantities : null,
    templateId,
    placeholders,
    useCustomTemplate ? customTemplate : null,
    letters,
    dividerTypes,
    dividerRarities,
    labelLayout,
  ])
  const error = failure?.inputsKey === inputsKey ? failure.message : null

  const handleGenerate = async () => {
    const setError = (message: string | null) =>
      setFailure(message === null ? null : { message, inputsKey })
    const hasSelection = selectedIds.length > 0
    if (!hasSelection) {
      setError(
        `Please select at least one ${viewMode === 'types' ? 'type' : 'set'} before generating the PDF.`
      )
      return
    }

    if (overLimitMessage) {
      setError(overLimitMessage)
      return
    }

    if (templateMessage) {
      setError(templateMessage)
      return
    }

    const labelsPerPage = labelsPerPageFor(
      templateId,
      Boolean(useCustomTemplate),
      customTemplate ?? null
    )

    if (placeholders < 0 || placeholders >= labelsPerPage) {
      setError(`Placeholders must be between 0 and ${labelsPerPage - 1}.`)
      return
    }

    setError(null)
    setLoading(true)

    try {
      const backendCustomTemplate =
        useCustomTemplate && customTemplate
          ? customTemplateToBackendFormat(customTemplate)
          : undefined

      const backendTemplateId = presetTemplate(templateId).id

      const expandedIds = expandByQuantity(selectedIds, quantities, useCustomQuantity)
      const blob = await generatePDF(
        viewMode === 'types'
          ? {
              cardTypeIds: expandedIds,
              template: backendTemplateId,
              placeholders,
              customTemplate: backendCustomTemplate,
              viewMode: 'types',
              cropMarks,
              labelLayout,
            }
          : {
              setIds: expandedIds,
              template: backendTemplateId,
              placeholders,
              customTemplate: backendCustomTemplate,
              viewMode: 'sets',
              letters: letters.length > 0 ? letters : undefined,
              dividerTypes: dividerTypes.length > 0 ? dividerTypes : undefined,
              rarities: dividerRarities.length > 0 ? dividerRarities : undefined,
              cropMarks,
              labelLayout,
            }
      )

      setShowDonateModal(true)

      // Delay download so the donate modal renders before mobile navigates away
      const url = URL.createObjectURL(blob)
      setTimeout(() => {
        const link = document.createElement('a')
        link.href = url
        link.download = 'mtg_labels.pdf'
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        // Delay revoke so mobile browser can finish opening the file
        setTimeout(() => URL.revokeObjectURL(url), 5000)
      }, 300)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate PDF. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // Show a click-triggered error, or proactively explain the disabled button
  // when the selection is over the label cap or the custom template is invalid.
  const displayMessage = error ?? overLimitMessage ?? templateMessage

  return (
    <>
      {displayMessage && <ErrorDisplay message={displayMessage} />}

      <button
        onClick={handleGenerate}
        disabled={
          loading ||
          alphabetInvalid ||
          overLimit ||
          templateError !== null ||
          selectedIds.length === 0
        }
        className="h-9 px-4 py-0 flex items-center gap-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm"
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
              className="animate-spin"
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
              aria-hidden
            >
              <path d="M14 14V4.5L9.5 0H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2zM9.5 3A1.5 1.5 0 0 0 11 4.5h2V14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1h5.5z" />
              <path d="M4.603 14.087a.8.8 0 0 1-.438-.42c-.195-.388-.13-.776.08-1.102.198-.307.526-.568.897-.787a7.7 7.7 0 0 1 1.482-.645 20 20 0 0 0 1.062-2.227 7.3 7.3 0 0 1-.43-1.295c-.086-.4-.119-.796-.046-1.136.075-.354.274-.672.65-.823.192-.077.4-.12.602-.077a.7.7 0 0 1 .477.365c.088.164.12.356.127.538.007.188-.012.396-.047.614-.084.51-.27 1.134-.52 1.794a11 11 0 0 0 .98 1.686 5.8 5.8 0 0 1 1.334.05c.364.066.734.195.96.465.12.144.193.32.2.518.007.192-.047.382-.138.563a1.04 1.04 0 0 1-.354.416.86.86 0 0 1-.51.138c-.331-.014-.654-.196-.933-.417a5.7 5.7 0 0 1-.911-.95 11.7 11.7 0 0 0-1.997.406 11.3 11.3 0 0 1-1.02 1.51c-.292.35-.609.656-.927.787a.8.8 0 0 1-.58.029m1.379-1.901q-.25.115-.459.238c-.328.194-.541.383-.647.547-.094.145-.096.25-.04.361q.016.032.026.044l.035-.012c.137-.056.355-.235.635-.572a8 8 0 0 0 .45-.606m1.64-1.33a13 13 0 0 1 1.01-.193 12 12 0 0 1-.51-.858 21 21 0 0 1-.5 1.05zm2.446.45q.226.245.435.41c.24.19.407.253.498.256a.1.1 0 0 0 .07-.015.3.3 0 0 0 .094-.125.44.44 0 0 0 .059-.2.1.1 0 0 0-.026-.063c-.052-.062-.2-.152-.518-.209a4 4 0 0 0-.612-.053zM8.078 7.8a7 7 0 0 0 .2-.828q.046-.282.038-.465a.6.6 0 0 0-.032-.198.5.5 0 0 0-.145.04c-.087.035-.158.106-.196.283-.04.192-.03.469.046.822q.036.167.09.346z" />
            </svg>
            PDF
          </>
        )}
      </button>

      {/* Portaled out of the header: it would otherwise inherit the nav's
          text color and sit inside its stacking context. */}
      {showDonateModal &&
        createPortal(
          <Suspense fallback={null}>
            <DonateModal onClose={() => setShowDonateModal(false)} />
          </Suspense>,
          document.body
        )}
    </>
  )
}
