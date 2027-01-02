import { GAME } from '@game'
import { useState, useMemo, useDeferredValue, Suspense } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { useGetSets, useGetCardTypes } from './api/queries/default/default'
import { useSelection } from './hooks/useSelection'
import { useTypeSelection } from './hooks/useTypeSelection'
import { useSetIcons } from './hooks/useSetIcons'
import { useCustomTemplates } from './hooks/useCustomTemplates'
import { useLabelLayouts } from './hooks/useLabelLayouts'
import type { LayoutSample } from './types/labelLayout'
import { useSetFilterPreferences } from './hooks/useSetFilterPreferences'
import { useSetNames } from './hooks/useSetNames'
import { useListNames } from './hooks/useListNames'
import { useSetSort } from './hooks/useSetSort'
import { useLazyPanel } from './hooks/useLazyPanel'
import { useSetBrowser } from './hooks/useSetBrowser'
import { useTypeBrowser } from './hooks/useTypeBrowser'
import { useLabelCounts } from './hooks/useLabelCounts'
import { lazyPanel } from './utils/chunkReload'
import { printJob, type PrintInputs } from './utils/printJob'
import { applyFilters, isSetFilterModified } from './utils/filtering'
import { groupSetsByType } from './utils/grouping'
import { knownSetIds, removeIds, setIds } from './utils/selection'
import { sortSets } from './utils/setSort'
import { sortDividerTypeIds } from './utils/dividerTypes'
import { displaySetName, printedSetNames } from './utils/setNames'
import { cardDividerLayout } from './utils/layoutEngine/cardDivider'
import { isCardSheet, labelGeometry, templateBadgeLabel } from './utils/templateUtils'
import { Header } from './components/Layout/Header'
import { PDFGenerator } from './components/PDFGenerator/PDFGenerator'
import { SetList } from './components/SetList/SetList'
import { TypeList } from './components/TypeList/TypeList'
import { ListToolbar } from './components/ListToolbar/ListToolbar'
import { HiddenSetsNotice } from './components/HiddenSetsNotice/HiddenSetsNotice'
const MatrixBuilder = lazyPanel(() =>
  import('./components/MatrixBuilder/MatrixBuilder').then(m => ({ default: m.MatrixBuilder }))
)
const TemplateCustomizer = lazyPanel(() =>
  import('./components/TemplateCustomizer/TemplateCustomizer').then(m => ({
    default: m.TemplateCustomizer,
  }))
)
const SetFilterCustomizer = lazyPanel(() =>
  import('./components/SetFilterCustomizer/SetFilterCustomizer').then(m => ({
    default: m.SetFilterCustomizer,
  }))
)
import { ErrorDisplay } from './components/ErrorDisplay'
import { EmptyState, NoSearchResults } from './components/EmptyState/EmptyState'
import { LoadingSkeleton } from './components/LoadingSkeleton'
import type { MTGSet, ViewMode } from './types'

/** The most selected sets offered as layout samples. */
const MAX_LAYOUT_SAMPLES = 20

function App() {
  const setsQuery = useGetSets()
  const typesQuery = useGetCardTypes({ query: { enabled: GAME.hasCardTypes } })
  const iconsQuery = useSetIcons()
  const { data: setsResponse, isLoading: setsLoading, error: setsError } = setsQuery
  const { data: typesResponse, isLoading: typesLoading, error: typesError } = typesQuery
  const setIconsMap = iconsQuery.data?.sets
  const rarityIcons = iconsQuery.data?.rarities
  const selectionApi = useSelection()
  const {
    selection: storedSelection,
    toggleSetSelection,
    deselectSets,
    setQuantity,
    setTemplate,
    setPlaceholders,
    setCustomTemplate,
    setUseCustomTemplate,
    setUseCustomQuantity,
    setCropMarks,
    setAlphabet,
    setRarities,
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
  const setNamesApi = useSetNames()
  const { setNames } = setNamesApi
  const listNames = useListNames(setNames)
  const { setSort, setSetSort } = useSetSort()
  const customTemplatesApi = useCustomTemplates()
  const labelLayoutsApi = useLabelLayouts()

  const rawSets: MTGSet[] = useMemo(() => setsResponse?.data ?? [], [setsResponse?.data])
  const sets: MTGSet[] = useMemo(
    () => applyFilters(rawSets, setFilterPreferences),
    [rawSets, setFilterPreferences]
  )
  // Everything below counts and prints this one: a stored set Scryfall no longer
  // lists would be counted but never printed. In the list's order rather than the
  // order the boxes were ticked in, with the sets the filters hide at the end.
  const selection = useMemo(() => {
    const listed = Object.values(groupSetsByType(sets, setSort, listNames)).flat()
    const selectedSetIds = knownSetIds(storedSelection.selectedSetIds, [
      ...listed,
      ...sortSets(rawSets, setSort, listNames),
    ])
    return { ...storedSelection, selectedSetIds }
  }, [storedSelection, sets, rawSets, setSort, listNames])
  const hiddenSetIds = useMemo(
    () => removeIds(selection.selectedSetIds, setIds(sets)),
    [selection.selectedSetIds, sets]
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

  const setBrowser = useSetBrowser(
    sets,
    deferredSearchQuery,
    { ...selectionApi, selectedSetIds: selection.selectedSetIds },
    listNames,
    setSort
  )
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

  const { templateId, useCustomTemplate, customTemplate } = selection
  const cardSheet = isCardSheet(templateId, useCustomTemplate, customTemplate)
  // Null prints Classic, which the backend builds itself.
  const printedLayout = useMemo(
    () =>
      labelLayoutsApi.selectedLayout ??
      cardDividerLayout(labelGeometry(templateId, useCustomTemplate, customTemplate)),
    [labelLayoutsApi.selectedLayout, templateId, useCustomTemplate, customTemplate]
  )

  // Only the edited names and those that differ from Scryfall's, which the backend has.
  const selectedSetNames = useMemo(() => {
    const selected = new Set(selection.selectedSetIds)
    return printedSetNames(
      rawSets.filter(s => selected.has(s.id)),
      setNames,
      cardSheet
    )
  }, [rawSets, selection.selectedSetIds, setNames, cardSheet])

  // The PDF button prints this, and the layout editor previews it.
  const printInputs: PrintInputs = {
    selectedSetIds: selection.selectedSetIds,
    selectedTypeIds: orderedTypeIds,
    viewMode,
    quantities: viewMode === 'types' ? typeQuantities : selection.quantities,
    useCustomQuantity: selection.useCustomQuantity,
    templateId: selection.templateId,
    placeholders: selection.placeholders,
    customTemplate: selection.customTemplate,
    useCustomTemplate: selection.useCustomTemplate,
    alphabet: selection.alphabet,
    rarities: selection.rarities,
    cropMarks: selection.cropMarks,
    setNames: selectedSetNames,
    setsLoaded: setsResponse !== undefined,
  }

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
    if (!first) return null
    const name = displaySetName(first, setNames)
    return { name, code: first.code, releasedAt: first.released_at }
  }, [rawSets, selection.selectedSetIds, setNames])

  // The Label Layout card and editor preview the selected sets (resolved against
  // the unfiltered list, like the Matrix sample), then the set whose shown name is
  // longest, which shows how a layout shortens text.
  const layoutSamples = useMemo((): LayoutSample[] => {
    const byId = new Map(rawSets.map(s => [s.id, s]))
    const toSample = (s: MTGSet): LayoutSample => ({
      id: s.id,
      item: { ...s, short_name: printedSetNames([s], setNames, cardSheet)[s.id] },
      iconUri: setIconsMap?.[s.id] ?? s.icon_svg_uri ?? undefined,
      rarityIconUri: rarityIcons?.[GAME.samples.rarity],
    })
    const samples = selection.selectedSetIds.slice(0, MAX_LAYOUT_SAMPLES).flatMap(id => {
      const set = byId.get(id)
      return set ? [toSample(set)] : []
    })
    const longest = rawSets.reduce<MTGSet | undefined>(
      (best, s) =>
        best && displaySetName(best, setNames).length >= displaySetName(s, setNames).length
          ? best
          : s,
      undefined
    )
    if (longest && !samples.some(s => s.id === longest.id)) samples.push(toSample(longest))
    return samples
  }, [rawSets, selection.selectedSetIds, setIconsMap, rarityIcons, setNames, cardSheet])

  // An outage usually fails all three requests, so load again whatever is missing.
  const retryFailed = () => {
    for (const query of [setsQuery, typesQuery, iconsQuery]) {
      if (query.isError) void query.refetch()
    }
  }

  const clearSearch = () => setSearchQuery('')
  const setCount = setBrowser.filteredSets.length
  const typeCount = typeBrowser.listedTypeIds.length
  // The Sets or Types tab's list, for the toolbar's match count and Select All.
  const listed =
    viewMode === 'sets'
      ? { count: setCount, noun: setCount === 1 ? 'set' : 'sets', browser: setBrowser }
      : viewMode === 'types'
        ? { count: typeCount, noun: 'types', browser: typeBrowser }
        : null

  // The tab's content: a skeleton, the error, or the tab's list (or why it's empty).
  const tabContent = () => {
    if (isLoading) return <LoadingSkeleton />
    if (error) {
      return (
        <div className="text-center py-12">
          <ErrorDisplay message={error instanceof Error ? error.message : String(error)} />
          <button type="button" onClick={retryFailed} className="btn mt-4">
            Try again
          </button>
        </div>
      )
    }
    if (viewMode === 'matrix') {
      return (
        <Suspense fallback={<LoadingSkeleton />}>
          <MatrixBuilder
            selectedSetCount={selection.selectedSetIds.length}
            sampleSet={sampleSet}
            selectedTypeIds={selectedTypeIds}
            groupedTypes={cardTypes}
            alphabet={selection.alphabet}
            rarityIcons={rarityIcons}
            rarities={selection.rarities}
            dividersPerSet={counts.dividersPerSet}
            setLabelCount={counts.setLabelCount}
            totalLabels={counts.totalLabels}
            onAlphabetChange={setAlphabet}
            onRaritiesChange={setRarities}
            onGoToSets={() => setViewMode('sets')}
            onGoToTypes={() => setViewMode('types')}
          />
        </Suspense>
      )
    }
    const query = deferredSearchQuery.trim()
    if (viewMode === 'types') {
      if (isSearching && typeCount === 0) {
        return <NoSearchResults noun="types" query={query} onClear={clearSearch} />
      }
      return (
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
      )
    }
    if (isSearching && setCount === 0) {
      return <NoSearchResults noun="sets" query={query} onClear={clearSearch} />
    }
    if (sets.length === 0) {
      return (
        <EmptyState
          icon="filter"
          title="No sets match your filters"
          message="All sets were excluded by your current filter preferences."
          action="Reset filters to defaults"
          onAction={resetSetFilter}
        />
      )
    }
    return (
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
        setNames={setNames}
        onRenameSet={setNamesApi.renameSet}
        onResetSetName={setNamesApi.resetSetName}
      />
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-mtg-bg text-mtg-text">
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
            {...printInputs}
            labelLayout={printedLayout}
            renamedSetCount={selection.selectedSetIds.filter(id => id in setNames).length}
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
            cropMarks={selection.cropMarks}
            templateId={selection.templateId}
            placeholders={selection.placeholders}
            customTemplatesApi={customTemplatesApi}
            onCustomTemplateChange={setCustomTemplate}
            onUseCustomTemplateChange={setUseCustomTemplate}
            onUseCustomQuantityChange={setUseCustomQuantity}
            onCropMarksChange={setCropMarks}
            onPlaceholdersChange={setPlaceholders}
            onTemplateChange={setTemplate}
            labelLayoutsApi={labelLayoutsApi}
            layoutSamples={layoutSamples}
            printJob={printJob(printInputs)}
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
            setNames={setNames}
            onResetSetName={setNamesApi.resetSetName}
            onResetAllSetNames={setNamesApi.resetAllSetNames}
          />
        )}
      </Suspense>

      {/* Focusable so a row that a rename or reset hides can hand its focus here. */}
      <main tabIndex={-1} className="container mx-auto px-4 py-4 flex-1 min-h-[50vh] outline-none">
        <ListToolbar
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          labelCount={viewMode === 'types' ? counts.totalTypeLabels : counts.totalLabels}
          pageCount={viewMode === 'types' ? counts.typePageCount : counts.pageCount}
          matches={isSearching && listed ? `${listed.count} ${listed.noun}` : undefined}
          sort={viewMode === 'sets' ? { value: setSort, onChange: setSetSort } : undefined}
          selectAll={
            listed
              ? {
                  hidden: listed.count === 0,
                  allSelected: listed.browser.allSelected,
                  onClick: listed.browser.toggleAll,
                }
              : undefined
          }
        />

        {/* The Sets and Matrix tabs print these too, though the list doesn't show them. */}
        {viewMode !== 'types' && rawSets.length > 0 && hiddenSetIds.length > 0 && (
          <HiddenSetsNotice
            count={hiddenSetIds.length}
            onDeselect={() => deselectSets(hiddenSetIds)}
          />
        )}

        {tabContent()}
      </main>

      <Analytics />
      <SpeedInsights />
    </div>
  )
}

export default App
