import { afterEach, describe, expect, it, vi } from 'vitest'
import { generatePDF } from '../client'

async function sentNames(options: Partial<Parameters<typeof generatePDF>[0]>) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['pdf']) })
  vi.stubGlobal('fetch', fetchMock)
  await generatePDF({
    setIds: ['s1'],
    template: 'avery5160',
    placeholders: 0,
    viewMode: 'sets',
    ...options,
  })
  return (fetchMock.mock.calls[0][1].body as FormData).get('set_names')
}

describe('generatePDF setNames', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends them as JSON', async () => {
    expect(await sentNames({ setNames: { s1: 'Mine, "really"' } })).toBe(
      '{"s1":"Mine, \\"really\\""}'
    )
  })

  it('omits them when there are none, and in the types view', async () => {
    expect(await sentNames({})).toBeNull()
    expect(await sentNames({ setNames: {} })).toBeNull()
    expect(await sentNames({ viewMode: 'types', setNames: { s1: 'Mine' } })).toBeNull()
  })
})
