import { useMemo } from 'react'
import type { SelectionState } from '../types'
import type { ViewMode } from '../components/ViewToggle/ViewToggle'
import { countDividersPerSet, countLabelItems } from '../utils/labelCount'
import { resolveLetters } from '../utils/letters'
import { labelsPerPage } from '../utils/templateUtils'

function pagesFor(placeholders: number, labels: number, perPage: number): number {
  const totalSlots = placeholders + labels
  return totalSlots > 0 ? Math.ceil(totalSlots / perPage) : 0
}

/**
 * Label and page totals for the counter above the list. The Matrix tab expands
 * each selected set into the letter x type cross-product, so its totals differ
 * from the plain Sets tab; the Types tab counts the selected types.
 */
export function useLabelCounts(
  selection: SelectionState,
  viewMode: ViewMode,
  selectedTypeIds: string[],
  typeQuantities: Record<string, number>
) {
  const { selectedSetIds, quantities, useCustomQuantity, placeholders } = selection
  const letterCount = useMemo(() => resolveLetters(selection.alphabet).length, [selection.alphabet])
  const dividersPerSet = countDividersPerSet(letterCount, selectedTypeIds.length)

  // Selected sets expanded by their custom quantities: the number of set
  // copies the matrix multiplies its dividers over.
  const setLabelCount = countLabelItems(selectedSetIds, quantities, useCustomQuantity, 0)
  const totalLabels = countLabelItems(
    selectedSetIds,
    quantities,
    useCustomQuantity,
    viewMode === 'matrix' ? dividersPerSet : 0
  )
  let totalTypeLabels = 0
  for (const typeId of selectedTypeIds) {
    totalTypeLabels += useCustomQuantity ? typeQuantities[typeId] || 1 : 1
  }

  const perPage = labelsPerPage(
    selection.templateId,
    selection.useCustomTemplate,
    selection.customTemplate
  )

  return {
    dividersPerSet,
    setLabelCount,
    totalLabels,
    pageCount: pagesFor(placeholders, totalLabels, perPage),
    totalTypeLabels,
    typePageCount: pagesFor(placeholders, totalTypeLabels, perPage),
  }
}
