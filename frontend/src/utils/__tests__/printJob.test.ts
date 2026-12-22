import { describe, expect, it } from 'vitest'
import { MAX_LABEL_ITEMS } from '../../constants/limits'
import { presetToCustom } from '../templateUtils'
import { printJob, type PrintInputs } from '../printJob'

const base: PrintInputs = {
  selectedSetIds: ['a', 'b'],
  selectedTypeIds: ['Blue:Instant'],
  quantities: {},
  useCustomQuantity: false,
  templateId: 'avery5160',
  placeholders: 0,
  alphabet: { mode: 'custom', customInput: 'A-B' },
  rarities: ['rare'],
}

describe('printJob', () => {
  it('leaves the matrix axes out of the Sets tab', () => {
    const { labelCount, request, problem } = printJob({ ...base, viewMode: 'sets' })
    expect(problem).toBeNull()
    expect(labelCount).toBe(2)
    expect(request).toMatchObject({ viewMode: 'sets', setIds: ['a', 'b'] })
    expect(request.letters ?? request.rarities ?? request.dividerTypes).toBeUndefined()
  })

  it('multiplies sets by the matrix axes', () => {
    const { labelCount, request } = printJob({ ...base, viewMode: 'matrix' })
    expect(labelCount).toBe(4)
    expect(request).toMatchObject({
      viewMode: 'sets',
      letters: ['A', 'B'],
      rarities: ['rare'],
      dividerTypes: ['Blue:Instant'],
    })
  })

  it.each(['sets', 'matrix'] as const)(
    'waits for the set list before printing on the %s view',
    viewMode => {
      expect(printJob({ ...base, viewMode, setsLoaded: false }).problem).toEqual({
        kind: 'loading',
        message: "The set list hasn't loaded yet. Please try again in a moment.",
      })
    }
  )

  it('needs no set list for types, and an empty selection stays empty', () => {
    expect(printJob({ ...base, viewMode: 'types', setsLoaded: false }).problem).toBeNull()
    const empty = printJob({ ...base, selectedSetIds: [], setsLoaded: false })
    expect(empty.problem?.kind).toBe('empty')
  })

  it('sends the set names with sets and the matrix, not with types', () => {
    const inputs = { ...base, setNames: { a: 'Mine' } }
    expect(printJob({ ...inputs, viewMode: 'sets' }).request.setNames).toEqual({ a: 'Mine' })
    expect(printJob({ ...inputs, viewMode: 'matrix' }).request.setNames).toEqual({ a: 'Mine' })
    expect(printJob({ ...inputs, viewMode: 'types' }).request.setNames).toBeUndefined()
  })

  it('prints the types, not the sets, on the Types tab', () => {
    const { labelCount, request } = printJob({ ...base, viewMode: 'types' })
    expect(labelCount).toBe(1)
    expect(request).toMatchObject({ viewMode: 'types', cardTypeIds: ['Blue:Instant'] })
    expect(request.setIds).toBeUndefined()
  })

  it.each<[string, Partial<PrintInputs>, string]>([
    ['nothing selected', { selectedSetIds: [] }, 'empty'],
    ['too many skipped labels', { placeholders: 30 }, 'placeholders'],
    ['too many labels', { useCustomQuantity: true, quantities: { a: MAX_LABEL_ITEMS } }, 'tooMany'],
    [
      'bad custom letters',
      { viewMode: 'matrix', alphabet: { mode: 'custom', customInput: '??' } },
      'letters',
    ],
    [
      'a bad custom template',
      {
        useCustomTemplate: true,
        customTemplate: { ...presetToCustom('avery5160', 'in'), labelWidth: 0 },
      },
      'template',
    ],
  ])('finds %s', (_, inputs, kind) => {
    expect(printJob({ ...base, ...inputs }).problem?.kind).toBe(kind)
  })
})
