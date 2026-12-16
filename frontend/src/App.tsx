import { useState, useMemo, useDeferredValue, lazy, Suspense } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { useApiSetsApiSetsGet, useApiCardTypesApiCardTypesGet } from './api/queries/default/default'
import { useSelection } from './hooks/useSelection'
import { useTypeSelection } from './hooks/useTypeSelection'
import { useSetIcons } from './hooks/useSetIcons'
import { useCustomTemplates } from './hooks/useCustomTemplates'
import { useSetFilterPreferences } from './hooks/useSetFilterPreferences'
import { useLazyPanel } from './hooks/useLazyPanel'
import { useSetBrowser } from './hooks/useSetBrowser'
import { useTypeBrowser } from './hooks/useTypeBrowser'
import { useLabelCounts } from './hooks/useLabelCounts'
import { applyFilters, isSetFilterModified } from './utils/filtering'
import { sortDividerTypeIds } from './utils/dividerTypes'
import { templateBadgeLabel } from './utils/templateUtils'
import { Header } from './components/Layout/Header'
import { PDFGenerator } from './components/PDFGenerator/PDFGenerator'
import { Footer } from './components/Layout/Footer'
import { SetList } from './components/SetList/SetList'
import { TypeList } from './components/TypeList/TypeList'
import { ViewToggle, type ViewMode } from './components/ViewToggle/ViewToggle'
const MatrixBuilder = lazy(() =>
  import('./components/MatrixBuilder/MatrixBuilder').then(m => ({ default: m.MatrixBuilder }))
)
const TemplateCustomizer = lazy(() =>
  import('./components/TemplateCustomizer/TemplateCustomizer').then(m => ({
    default: m.TemplateCustomizer,
  }))
)
const SetFilterCustomizer = lazy(() =>
  import('./components/SetFilterCustomizer/SetFilterCustomizer').then(m => ({
    default: m.SetFilterCustomizer,
  }))
)
import { ErrorDisplay } from './components/ErrorDisplay'
import { EmptyState, NoSearchResults } from './components/EmptyState/EmptyState'
import { LoadingSkeleton } from './components/LoadingSkeleton'
import type { MTGSet } from './types'

function SelectAllButton({
  hidden,
  allSelected,
  onClick,
}: {
  hidden: boolean
  allSelected: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`h-9 px-3 py-0 flex items-center border border-mtg-border rounded hover:bg-mtg-hover-bg transition-colors text-sm focus-visible:ring-2 focus-visible:ring-mtg-accent ${hidden ? 'invisible' : ''}`}
    >
      {allSelected ? 'Deselect All' : 'Select All'}
    </button>
  )
}

function App() {
  const { data: setsResponse, isLoading: setsLoading, error: setsError } = useApiSetsApiSetsGet()
  const {
    data: typesResponse,
    isLoading: typesLoading,
    error: typesError,
  } = useApiCardTypesApiCardTypesGet()
  const { data: setIconsMap } = useSetIcons()
  const selectionApi = useSelection()
  const {
    selection,
    toggleSetSelection,
    setQuantity,
    setTemplate,
    setPlaceholders,
    setCustomTemplate,
    setUseCustomTemplate,
    setUseCustomQuantity,
    setAlphabet,
  } = selectionApi
  const typeSelectionApi = useTypeSelection()
  const { typeSelection, toggleTypeSelection, setTypeQuantity } = typeSelectionApi
  const { selectedTypeIds, quantities: typeQuantities } = typeSelection

  const {
    preferences: setFilterPreferences,
    setActiveSetTypes,
    setIgnoredSetCodes,
    setMinimumSetSize,
    reset: resetSetFilter,
  } = useSetFilterPreferences()
  const customTemplatesApi = useCustomTemplates()

  const rawSets: MTGSet[] = useMemo(() => setsResponse?.data ?? [], [setsResponse?.data])
  const sets: MTGSet[] = useMemo(
    () => applyFilters(rawSets, setFilterPreferences),
    [rawSets, setFilterPreferences]
  )
  const cardTypes: Record<string, string[]> = useMemo(
    () => typesResponse?.data ?? {},
    [typesResponse?.data]
  )

  const [searchQuery, setSearchQuery] = useState('')
  // The input renders `searchQuery` immediately; the (large) filtered lists
  // render from the deferred copy, so typing never waits on a list re-render.
  const deferredSearchQuery = useDeferredValue(searchQuery)
  const isSearching = deferredSearchQuery.trim() !== ''
  const templatePanel = useLazyPanel()
  const setFilterPanel = useLazyPanel()
  const [viewMode, setViewMode] = useState<ViewMode>('sets')

  const setBrowser = useSetBrowser(sets, deferredSearchQuery, {
    ...selectionApi,
    selectedSetIds: selection.selectedSetIds,
  })
  const typeBrowser = useTypeBrowser(cardTypes, deferredSearchQuery, {
    ...typeSelectionApi,
    selectedTypeIds,
  })
  const counts = useLabelCounts(selection, viewMode, selectedTypeIds, typeQuantities)

  // Print the types in the order the picker lays them out rather than the order
  // the boxes were ticked in, so the PDF matches the matrix preview.
  const orderedTypeIds = useMemo(
    () => sortDividerTypeIds(selectedTypeIds, cardTypes),
    [selectedTypeIds, cardTypes]
  )

  const setFilterModified = useMemo(
    () => isSetFilterModified(setFilterPreferences),
    [setFilterPreferences]
  )

  // The Matrix tab crosses sets with card types, so it needs both requests.
  const isLoading =
    viewMode === 'sets'
      ? setsLoading
      : viewMode === 'types'
        ? typesLoading
        : setsLoading || typesLoading
  const error =
    viewMode === 'sets' ? setsError : viewMode === 'types' ? typesError : (setsError ?? typesError)

  // The Matrix tab previews the first selected set as it will print. Resolve it
  // against the unfiltered list: the selection outlives the set filter, so a
  // set hidden by the current filter is still printed and still previewable.
  const sampleSet = useMemo(() => {
    const first = rawSets.find(s => s.id === selection.selectedSetIds[0])
    return first ? { name: first.name, code: first.code, releasedAt: first.released_at } : null
  }, [rawSets, selection.selectedSetIds])

  const clearSearch = () => setSearchQuery('')
  const pages = (n: number) => `${n} ${n === 1 ? 'page' : 'pages'}`
  const labels = (n: number) => `${n} ${n === 1 ? 'label' : 'labels'}`

  return (
    <div className="min-h-screen flex flex-col bg-mtg-bg text-mtg-text transition-colors">
      <Header
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        templateCustomizerOpen={templatePanel.open}
        onTemplateToggle={templatePanel.toggle}
        templateBadgeLabel={templateBadgeLabel(
          selection.templateId,
          selection.useCustomTemplate,
          customTemplatesApi.templates
        )}
        setFilterOpen={setFilterPanel.open}
        onSetFilterToggle={setFilterPanel.toggle}
        setFilterModified={setFilterModified}
        downloadButton={
          <PDFGenerator
            selectedSetIds={selection.selectedSetIds}
            selectedTypeIds={orderedTypeIds}
            viewMode={viewMode}
            quantities={viewMode === 'types' ? typeQuantities : selection.quantities}
            useCustomQuantity={selection.useCustomQuantity}
            templateId={selection.templateId}
            placeholders={selection.placeholders}
            customTemplate={selection.customTemplate}
            useCustomTemplate={selection.useCustomTemplate}
            alphabet={selection.alphabet}
          />
        }
      />

      <Suspense fallback={null}>
        {templatePanel.mounted && (
          <TemplateCustomizer
            isOpen={templatePanel.open}
            customTemplate={selection.customTemplate}
            useCustomTemplate={selection.useCustomTemplate}
            useCustomQuantity={selection.useCustomQuantity}
            templateId={selection.templateId}
            placeholders={selection.placeholders}
            customTemplatesApi={customTemplatesApi}
            onCustomTemplateChange={setCustomTemplate}
            onUseCustomTemplateChange={setUseCustomTemplate}
            onUseCustomQuantityChange={setUseCustomQuantity}
            onPlaceholdersChange={setPlaceholders}
            onTemplateChange={setTemplate}
          />
        )}
      </Suspense>

      <Suspense fallback={null}>
        {setFilterPanel.mounted && (
          <SetFilterCustomizer
            isOpen={setFilterPanel.open}
            preferences={setFilterPreferences}
            allSets={rawSets}
            onActiveSetTypesChange={setActiveSetTypes}
            onIgnoredSetCodesChange={setIgnoredSetCodes}
            onMinimumSetSizeChange={setMinimumSetSize}
            onReset={resetSetFilter}
          />
        )}
      </Suspense>

      <main className="container mx-auto px-4 py-4 flex-1 min-h-[50vh]">
        <div className="flex items-center justify-between mb-4 min-h-9 flex-wrap gap-2">
          <div className="flex items-center gap-4">
            <ViewToggle viewMode={viewMode} onChange={setViewMode} />
            <span className="text-sm text-mtg-text-muted">
              {viewMode === 'types' ? (
                <>
                  {labels(counts.totalTypeLabels)} / {pages(counts.typePageCount)}
                  {isSearching && (
                    <span className="ml-2">
                      ({Object.values(typeBrowser.filteredTypes).flat().length} types found)
                    </span>
                  )}
                </>
              ) : (
                <>
                  {labels(counts.totalLabels)} / {pages(counts.pageCount)}
                  {viewMode === 'sets' && isSearching && (
                    <span className="ml-2">
                      ({setBrowser.filteredSets.length}{' '}
                      {setBrowser.filteredSets.length === 1 ? 'set' : 'sets'} found)
                    </span>
                  )}
                </>
              )}
            </span>
          </div>
          {viewMode === 'matrix' ? null : viewMode === 'sets' ? (
            <SelectAllButton
              hidden={setBrowser.filteredSets.length === 0}
              allSelected={setBrowser.allSelected}
              onClick={setBrowser.toggleAll}
            />
          ) : (
            <SelectAllButton
              hidden={Object.keys(typeBrowser.filteredTypes).length === 0}
              allSelected={typeBrowser.allSelected}
              onClick={typeBrowser.toggleAll}
            />
          )}
        </div>

        {isLoading ? (
          <LoadingSkeleton />
        ) : error ? (
          <div className="text-center py-12">
            <ErrorDisplay message={error instanceof Error ? error.message : String(error)} />
          </div>
        ) : viewMode === 'matrix' ? (
          <Suspense fallback={<LoadingSkeleton />}>
            <MatrixBuilder
              selectedSetCount={selection.selectedSetIds.length}
              sampleSet={sampleSet}
              selectedTypeIds={selectedTypeIds}
              groupedTypes={cardTypes}
              alphabet={selection.alphabet}
              dividersPerSet={counts.dividersPerSet}
              setLabelCount={counts.setLabelCount}
              totalLabels={counts.totalLabels}
              onAlphabetChange={setAlphabet}
              onGoToSets={() => setViewMode('sets')}
              onGoToTypes={() => setViewMode('types')}
            />
          </Suspense>
        ) : viewMode === 'sets' ? (
          setBrowser.filteredSets.length === 0 && isSearching ? (
            <NoSearchResults noun="sets" query={deferredSearchQuery.trim()} onClear={clearSearch} />
          ) : sets.length === 0 ? (
            <EmptyState
              icon="filter"
              title="No sets match your filters"
              message="All sets were excluded by your current filter preferences."
              action="Reset filters to defaults"
              onAction={resetSetFilter}
            />
          ) : (
            <SetList
              groupedSets={setBrowser.groupedSets}
              selectedSetIds={selection.selectedSetIds}
              quantities={selection.quantities}
              useCustomQuantity={selection.useCustomQuantity}
              onToggleSet={toggleSetSelection}
              onQuantityChange={setQuantity}
              openGroups={setBrowser.openGroups}
              onToggleGroup={setBrowser.toggleGroup}
              onSelectGroup={setBrowser.selectGroup}
              setIconsMap={setIconsMap}
            />
          )
        ) : Object.keys(typeBrowser.filteredTypes).length === 0 && isSearching ? (
          <NoSearchResults noun="types" query={deferredSearchQuery.trim()} onClear={clearSearch} />
        ) : (
          <TypeList
            groupedTypes={typeBrowser.filteredTypes}
            selectedTypeIds={selectedTypeIds}
            quantities={typeQuantities}
            useCustomQuantity={selection.useCustomQuantity}
            onToggleType={toggleTypeSelection}
            onQuantityChange={setTypeQuantity}
            openGroups={typeBrowser.openGroups}
            onToggleGroup={typeBrowser.toggleGroup}
            onSelectGroup={typeBrowser.selectGroup}
          />
        )}
      </main>

      {!isLoading && <Footer />}
      <Analytics />
      <SpeedInsights />
    </div>
  )
}

export default App
