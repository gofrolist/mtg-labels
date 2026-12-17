import { describe, it, expect, vi, afterEach } from 'vitest'
import { generatePDF } from '../client'

function mockFetchOk() {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    blob: async () => new Blob(['pdf'], { type: 'application/pdf' }),
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function sentForm(options: Partial<Parameters<typeof generatePDF>[0]>): Promise<FormData> {
  const fetchMock = mockFetchOk()
  await generatePDF({
    setIds: ['s1'],
    template: 'avery5160',
    placeholders: 0,
    viewMode: 'sets',
    ...options,
  })
  return fetchMock.mock.calls[0][1].body as FormData
}

// The matrix axes beyond the sets: letters, divider types and rarities. Each is sent as
// one comma-joined field, and only for the sets view.
describe.each([
  { option: 'letters', field: 'letters', values: ['A', 'B', 'C'], joined: 'A,B,C' },
  {
    option: 'dividerTypes',
    field: 'divider_types',
    values: ['White:Creature', 'Blue:Instant'],
    joined: 'White:Creature,Blue:Instant',
  },
  { option: 'rarities', field: 'rarities', values: ['rare', 'mythic'], joined: 'rare,mythic' },
] as const)('generatePDF $option', ({ option, field, values, joined }) => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('appends them joined by comma for the sets view', async () => {
    const body = await sentForm({ [option]: values })
    expect(body.get(field)).toBe(joined)
  })

  it('omits them when none are provided', async () => {
    const body = await sentForm({})
    expect(body.get(field)).toBeNull()
  })

  it('omits them in the types view', async () => {
    const body = await sentForm({
      setIds: undefined,
      cardTypeIds: ['White:Creature'],
      viewMode: 'types',
      [option]: values,
    })
    expect(body.get(field)).toBeNull()
  })
})

describe('generatePDF cropMarks', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each(['sets', 'types'] as const)('sends crop_marks in the %s view when on', async viewMode => {
    const body = await sentForm({ viewMode, cropMarks: true })
    expect(body.get('crop_marks')).toBe('true')
  })

  it('omits crop_marks when off', async () => {
    expect((await sentForm({ cropMarks: false })).get('crop_marks')).toBeNull()
    expect((await sentForm({})).get('crop_marks')).toBeNull()
  })
})
