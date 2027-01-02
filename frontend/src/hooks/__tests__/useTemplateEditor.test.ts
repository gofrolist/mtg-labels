import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTemplateEditor, type TemplateEditorOptions } from '../useTemplateEditor'
import type { CustomTemplatesApi } from '../useCustomTemplates'
import { presetToCustom } from '../../utils/templateUtils'
import type { CustomTemplateDimensions } from '../../types'

const PRESET = presetToCustom('avery5160', 'in')

function setup(
  overrides: Partial<TemplateEditorOptions> = {},
  saved: { id: string; name: string; cropMarks?: boolean }[] = []
) {
  const api = {
    templates: saved.map(s => ({ ...s, template: PRESET })),
    saveTemplate: vi.fn((name: string, template: CustomTemplateDimensions, cropMarks: boolean) => ({
      id: 'new',
      name,
      template,
      cropMarks,
    })),
    updateTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
    loadTemplate: vi.fn((id: string) => {
      const found = saved.find(s => s.id === id)
      return found ? { ...found, template: PRESET } : null
    }),
  } satisfies CustomTemplatesApi
  const onCustomTemplateChange = vi.fn<(t: CustomTemplateDimensions | null) => void>()
  const onUseCustomTemplateChange = vi.fn<(v: boolean) => void>()
  const onTemplateChange = vi.fn<(id: string | null) => void>()
  const onCropMarksChange = vi.fn<(v: boolean) => void>()
  const opts: TemplateEditorOptions = {
    customTemplate: null,
    templateId: 'avery5160',
    cropMarks: false,
    customTemplatesApi: api,
    onCustomTemplateChange,
    onUseCustomTemplateChange,
    onTemplateChange,
    onCropMarksChange,
    ...overrides,
  }
  const { result } = renderHook(() => useTemplateEditor(opts))
  return {
    result,
    api,
    onCustomTemplateChange,
    onUseCustomTemplateChange,
    onTemplateChange,
    onCropMarksChange,
  }
}

describe('useTemplateEditor', () => {
  it('edits the selected preset until a custom template exists', () => {
    const { result } = setup()
    expect(result.current.template).toEqual(PRESET)
  })

  it('turning the custom template on seeds it from the preset', () => {
    const { result, onCustomTemplateChange, onUseCustomTemplateChange } = setup()
    act(() => result.current.handleToggle(true))
    expect(onCustomTemplateChange).toHaveBeenCalledWith(PRESET)
    expect(onUseCustomTemplateChange).toHaveBeenCalledWith(true)
  })

  it('an edit switches to a custom template and clears the preset', () => {
    const { result, onCustomTemplateChange, onTemplateChange } = setup()
    act(() => result.current.update({ columns: 4 }))
    expect(onCustomTemplateChange).toHaveBeenCalledWith({ ...PRESET, columns: 4 })
    expect(onTemplateChange).toHaveBeenCalledWith(null)
  })

  it.each(['sticky-a4', 'sticky-letter'])('selecting %s turns crop marks on', id => {
    const { result, onTemplateChange, onCropMarksChange } = setup()
    act(() => result.current.handleTemplateSelect(id))
    expect(onTemplateChange).toHaveBeenCalledWith(id)
    expect(onCropMarksChange).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('selecting a pre-cut sheet turns crop marks off', () => {
    const { result, onCropMarksChange } = setup()
    act(() => result.current.handleTemplateSelect('averyl7160'))
    expect(onCropMarksChange).toHaveBeenCalledExactlyOnceWith(false)
  })

  it.each([true, false])('a saved template brings back its crop marks: %s', cropMarks => {
    const saved = [{ id: 's1', name: 'Mine', cropMarks }]
    const loading = setup({ cropMarks: !cropMarks }, saved)
    act(() => loading.result.current.handleTemplateSelect('saved:s1'))
    expect(loading.onCropMarksChange).toHaveBeenCalledExactlyOnceWith(cropMarks)

    // Also when "Use Custom Template" goes back on, which had set the default preset's.
    const toggling = setup({ templateId: 'saved:s1', customTemplate: PRESET }, saved)
    act(() => toggling.result.current.handleToggle(true))
    expect(toggling.onCropMarksChange).toHaveBeenCalledExactlyOnceWith(cropMarks)
  })

  it('saving and overwriting a template store the crop marks setting', () => {
    const { result, api } = setup({ cropMarks: true }, [{ id: 's1', name: 'Mine' }])
    act(() => result.current.setSaveName('Fresh'))
    act(() => result.current.handleSave())
    expect(api.saveTemplate).toHaveBeenCalledWith('Fresh', PRESET, true)

    act(() => result.current.setSaveName('Mine'))
    act(() => result.current.handleSave())
    act(() => result.current.handleConfirmOverwrite())
    expect(api.updateTemplate).toHaveBeenCalledWith('s1', PRESET, true)
  })

  it('a template saved before crop marks were stored leaves them alone', () => {
    const { result, onCropMarksChange } = setup({}, [{ id: 's1', name: 'Mine' }])
    act(() => result.current.handleTemplateSelect('saved:s1'))
    expect(onCropMarksChange).not.toHaveBeenCalled()
  })

  it.each([null, 'saved:s1'])('leaving custom template %s turns crop marks off', templateId => {
    const { result, onCropMarksChange } = setup({ templateId })
    act(() => result.current.handleToggle(false))
    expect(onCropMarksChange).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('toggling custom on, or off an unedited preset, leaves crop marks alone', () => {
    const { result, onCropMarksChange } = setup({ templateId: 'sticky-a4' })
    act(() => result.current.handleToggle(true))
    act(() => result.current.handleToggle(false))
    expect(onCropMarksChange).not.toHaveBeenCalled()
  })

  it('the sticky sheets open in the editor with their round sizes', () => {
    const grid = { columns: 3, horizontalGap: 0, verticalGap: 0 }
    expect(setup({ templateId: 'sticky-a4' }).result.current.template).toEqual({
      ...grid,
      unit: 'mm',
      pageWidth: 210,
      pageHeight: 297,
      rows: 19,
      marginTop: 5,
      marginLeft: 5,
      labelWidth: 66.7,
      labelHeight: 15,
    })
    expect(setup({ templateId: 'sticky-letter' }).result.current.template).toEqual({
      ...grid,
      unit: 'in',
      pageWidth: 8.5,
      pageHeight: 11,
      rows: 18,
      marginTop: 0.2,
      marginLeft: 0.35,
      labelWidth: 2.6,
      labelHeight: 0.59,
    })
  })

  it('a roll opens in the editor as a page of one label', () => {
    expect(setup({ templateId: 'roll-50x30' }).result.current.template).toEqual({
      unit: 'mm',
      pageWidth: 50,
      pageHeight: 30,
      columns: 1,
      rows: 1,
      horizontalGap: 0,
      verticalGap: 0,
      marginTop: 0,
      marginLeft: 0,
      labelWidth: 50,
      labelHeight: 30,
    })
  })

  it('a page size in another unit converts the rest of the template', () => {
    const { result, onCustomTemplateChange } = setup()
    act(() => result.current.handlePageSize('a4'))
    const next = onCustomTemplateChange.mock.calls[0][0]!
    expect([next.unit, next.pageWidth, next.pageHeight]).toEqual(['mm', 210, 297])
    expect(next.labelWidth).toBeCloseTo(PRESET.labelWidth * 25.4, 1)
  })

  it('a unit change to the current unit does nothing', () => {
    const { result, onCustomTemplateChange } = setup()
    act(() => result.current.handleUnitChange('in'))
    expect(onCustomTemplateChange).not.toHaveBeenCalled()
  })

  it('saving under an existing name asks before overwriting', () => {
    const { result, api, onTemplateChange } = setup({}, [{ id: 's1', name: 'Mine' }])
    act(() => result.current.setSaveName('mine'))
    act(() => result.current.handleSave())
    expect(api.saveTemplate).not.toHaveBeenCalled()
    expect(result.current.confirmOverwrite).toEqual({ id: 's1', name: 'Mine' })

    act(() => result.current.handleConfirmOverwrite())
    expect(api.updateTemplate).toHaveBeenCalledWith('s1', PRESET, false)
    expect(onTemplateChange).toHaveBeenCalledWith('saved:s1')
    expect(result.current.confirmOverwrite).toBeNull()
  })

  it('saving under a new name selects the saved template', () => {
    const { result, api, onTemplateChange } = setup()
    act(() => result.current.setSaveName('  Fresh '))
    act(() => result.current.handleSave())
    expect(api.saveTemplate).toHaveBeenCalledWith('Fresh', PRESET, false)
    expect(onTemplateChange).toHaveBeenCalledWith('saved:new')
    expect(result.current.saveName).toBe('')
  })

  it('selecting a saved template loads it; selecting a preset drops the custom one', () => {
    const { result, onCustomTemplateChange, onTemplateChange } = setup({}, [
      { id: 's1', name: 'Mine' },
    ])
    act(() => result.current.handleTemplateSelect('saved:s1'))
    expect(onCustomTemplateChange).toHaveBeenLastCalledWith(PRESET)
    expect(onTemplateChange).toHaveBeenLastCalledWith('saved:s1')

    act(() => result.current.handleTemplateSelect('averyl7160'))
    expect(onCustomTemplateChange).toHaveBeenLastCalledWith(null)
    expect(onTemplateChange).toHaveBeenLastCalledWith('averyl7160')
  })

  it('deleting takes two clicks and resets to the default if it was selected', () => {
    const { result, api, onTemplateChange } = setup({ templateId: 'saved:s1' }, [
      { id: 's1', name: 'Mine' },
    ])
    expect(result.current.selectedSavedId).toBe('s1')
    act(() => result.current.handleDeleteSaved('s1'))
    expect(api.deleteTemplate).not.toHaveBeenCalled()
    expect(result.current.confirmingDeleteId).toBe('s1')

    act(() => result.current.handleDeleteSaved('s1'))
    expect(api.deleteTemplate).toHaveBeenCalledWith('s1')
    expect(onTemplateChange).toHaveBeenCalledWith('avery5160')
  })
})
