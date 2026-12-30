/**
 * What the PDF button prints for the current tab, selection and template. The label layout
 * editor's preview uses the same job, so it shows the same sheets.
 */
import { GAME } from '@game'
import type { GeneratePDFOptions } from '../api/client'
import { MAX_LABEL_ITEMS } from '../constants/limits'
import { presetTemplate } from '../constants/templates'
import type { AlphabetSelection, CustomTemplateDimensions, Rarity, ViewMode } from '../types'
import { countDividersPerSet, countLabelItems, expandByQuantity } from './labelCount'
import { parseLetterSpec, resolveLetters } from './letters'
import type { SetNames } from './setNames'
import { customTemplateError } from './templateValidation'
import { labelsPerPage } from './templateUtils'
import { customTemplateToBackendFormat } from './unitConversion'

const MATRIX_AXES = GAME.hasCardTypes
  ? 'sets, rarities, types or divider letters'
  : 'sets, rarities or divider letters'

export interface PrintInputs {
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
  /** The names to send for the selected sets (see printedSetNames). */
  setNames?: SetNames
  /** False until the set list, which the names come from, has loaded. */
  setsLoaded?: boolean
}

/** Why a job can't be printed. */
export interface PrintProblem {
  kind: 'tooMany' | 'template' | 'letters' | 'empty' | 'loading' | 'placeholders'
  message: string
}

export interface PrintJob {
  /** How many labels it prints, skipped positions not counted. */
  labelCount: number
  /** The /generate-pdf options, all but the label layout. */
  request: Omit<GeneratePDFOptions, 'labelLayout'>
  problem: PrintProblem | null
}

export function printJob({
  selectedSetIds,
  selectedTypeIds = [],
  viewMode = 'sets',
  quantities,
  useCustomQuantity,
  templateId,
  placeholders,
  customTemplate = null,
  useCustomTemplate = false,
  alphabet = { mode: 'off', customInput: '' },
  rarities = [],
  cropMarks = false,
  setNames,
  setsLoaded = true,
}: PrintInputs): PrintJob {
  // The matrix view prints set labels, so it posts the sets view mode with the
  // divider axes attached — the rarities and letters chosen there and the
  // types chosen in the Types tab. Those axes are ignored everywhere else, and an invalid
  // custom letter spec must not block the other two views.
  const isMatrix = viewMode === 'matrix'
  const letters = isMatrix ? resolveLetters(alphabet) : []
  const dividerTypes = isMatrix ? selectedTypeIds : []
  const dividerRarities = isMatrix ? rarities : []

  const selectedIds = viewMode === 'types' ? selectedTypeIds : selectedSetIds
  // One label per set, or per set x rarity x divider letter x divider type.
  const labelCount = countLabelItems(
    selectedIds,
    quantities,
    useCustomQuantity,
    isMatrix ? countDividersPerSet(letters.length, dividerTypes.length, dividerRarities.length) : 0
  )

  // Anything the backend would answer with a 400 is found here, to explain it up front.
  const findProblem = (): PrintProblem | null => {
    if (labelCount > MAX_LABEL_ITEMS) {
      const axes = isMatrix ? MATRIX_AXES : viewMode
      return {
        kind: 'tooMany',
        message:
          `This selection makes ${labelCount.toLocaleString()} labels, over the ${MAX_LABEL_ITEMS} maximum. ` +
          `Reduce the number of ${axes}.`,
      }
    }
    const templateError =
      useCustomTemplate && customTemplate ? customTemplateError(customTemplate) : null
    if (templateError) return { kind: 'template', message: `Custom template: ${templateError}` }
    if (isMatrix && alphabet.mode === 'custom' && !parseLetterSpec(alphabet.customInput).ok) {
      return { kind: 'letters', message: 'Fix the custom divider letters in the Matrix tab.' }
    }
    if (selectedIds.length === 0) {
      return {
        kind: 'empty',
        message: `Please select at least one ${viewMode === 'types' ? 'type' : 'set'} before generating the PDF.`,
      }
    }
    if (viewMode !== 'types' && !setsLoaded) {
      return {
        kind: 'loading',
        message: "The set list hasn't loaded yet. Please try again in a moment.",
      }
    }
    const perPage = labelsPerPage(templateId, useCustomTemplate, customTemplate)
    if (placeholders < 0 || placeholders >= perPage) {
      return {
        kind: 'placeholders',
        message: `Placeholders must be between 0 and ${perPage - 1}.`,
      }
    }
    return null
  }
  const problem = findProblem()

  const common = {
    template: presetTemplate(templateId).id,
    placeholders,
    customTemplate:
      useCustomTemplate && customTemplate && problem?.kind !== 'template'
        ? customTemplateToBackendFormat(customTemplate)
        : undefined,
    cropMarks,
  }
  // Over the cap there is nothing to post, and the list could be huge.
  const ids =
    problem?.kind === 'tooMany' ? [] : expandByQuantity(selectedIds, quantities, useCustomQuantity)
  const request: PrintJob['request'] =
    viewMode === 'types'
      ? { ...common, viewMode: 'types', cardTypeIds: ids }
      : {
          ...common,
          viewMode: 'sets',
          setIds: ids,
          setNames,
          letters: letters.length > 0 ? letters : undefined,
          dividerTypes: dividerTypes.length > 0 ? dividerTypes : undefined,
          rarities: dividerRarities.length > 0 ? dividerRarities : undefined,
        }
  return { labelCount, request, problem }
}
