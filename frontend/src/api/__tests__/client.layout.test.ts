import { describe, it, expect, vi, afterEach } from 'vitest'
import { generatePDF } from '../client'
import type { LabelLayout } from '../../types/labelLayout'

const layout: LabelLayout = {
  version: 2,
  id: 'mine',
  name: 'Mine',
  width: 189,
  height: 72,
  marginX: 7.2,
  marginY: 8,
  gap: 5,
  blocks: [
    {
      id: 'a',
      type: 'text',
      x: 0,
      y: 0,
      w: 189,
      h: 36,
      pinX: 'stretch',
      pinY: 'top',
      align: 'left',
      valign: 'top',
      showWhen: [],
      locked: false,
      text: '{code}',
      fallbacks: [],
      font: 'InterRegular',
      size: 12,
      minSize: 4,
      uppercase: false,
      overflow: 'shrink',
      lineHeight: 1.2,
      avoid: true,
    },
  ],
}

async function sentForm(labelLayout: LabelLayout | null): Promise<FormData> {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    blob: async () => new Blob(['pdf'], { type: 'application/pdf' }),
  })
  vi.stubGlobal('fetch', fetchMock)
  await generatePDF({
    setIds: ['s1'],
    template: 'avery5160',
    placeholders: 0,
    viewMode: 'sets',
    labelLayout,
  })
  return fetchMock.mock.calls[0][1].body as FormData
}

describe('generatePDF label_layout', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends the layout as JSON', async () => {
    const body = await sentForm(layout)
    expect(JSON.parse(body.get('label_layout') as string)).toEqual(layout)
  })

  it('sends nothing for Classic', async () => {
    const body = await sentForm(null)
    expect(body.has('label_layout')).toBe(false)
  })
})
