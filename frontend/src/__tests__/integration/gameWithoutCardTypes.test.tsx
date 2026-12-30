/** The app built for a game whose cards have no color and type: Sets and Matrix tabs only. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from '../../App'
import { fieldOptions, PALETTE_GROUPS } from '../../components/LabelLayoutEditor/fieldCatalog'
import { SAMPLE_KINDS } from '../../components/LabelLayoutEditor/samples'
import { ICON_FIELD_IDS } from '../../types/labelLayout'
import { printJob } from '../../utils/printJob'

vi.mock('@vercel/analytics/react', () => ({ Analytics: () => null }))
vi.mock('@vercel/speed-insights/react', () => ({ SpeedInsights: () => null }))
vi.mock('@game', async importOriginal => {
  const { GAME } = await importOriginal<typeof import('@game')>()
  return { GAME: { ...GAME, hasCardTypes: false } }
})

const SET = {
  id: 'a',
  name: 'Alpha Set',
  code: 'alp',
  set_type: 'expansion',
  card_count: 250,
  released_at: '2024-01-01',
  icon_svg_uri: null,
  scryfall_uri: null,
}

describe('a game without card types', () => {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => (url.includes('/api/sets') ? [SET] : {}),
  }))

  beforeEach(() => {
    localStorage.clear()
    fetchMock.mockClear()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('has a Sets and a Matrix tab, and splits sets by rarity and letter only', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Select all' }))
    expect(screen.queryByRole('button', { name: 'Types' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Matrix' }))
    await user.click(await screen.findByRole('checkbox', { name: 'Rare' }))
    expect(screen.getByRole('combobox', { name: /Alphabet divider letters/ })).toBeInTheDocument()
    expect(screen.getByText(/once per rarity and letter\. Leave/)).toBeInTheDocument()
    expect(screen.queryByText(/\btypes?\b/i)).not.toBeInTheDocument()
    expect(screen.getByText('ALP - Rare')).toBeInTheDocument()

    const urls = fetchMock.mock.calls.map(([url]) => url)
    expect(urls.some(url => url.includes('/api/sets'))).toBe(true)
    expect(urls.filter(url => url.includes('/api/card-types'))).toEqual([])
  })

  it('leaves the card type fields and samples out of the layout editor', () => {
    expect(PALETTE_GROUPS.map(g => g.title)).toEqual(['Set', 'Divider', 'Icon', 'Other'])
    expect(PALETTE_GROUPS.find(g => g.title === 'Divider')!.fields).toEqual([
      'rarity',
      'rarity_code',
      'letter',
    ])
    expect(PALETTE_GROUPS.find(g => g.title === 'Icon')!.fields).toEqual(['set_symbol'])
    expect(SAMPLE_KINDS.map(k => k.id)).toEqual(['set', 'rarity', 'letter'])
  })

  it('still names a card type field that a copy of Classic uses', () => {
    const ids = (current: 'set_symbol' | 'mana_symbol') =>
      fieldOptions(ICON_FIELD_IDS, current).map(o => o.value)
    expect(ids('set_symbol')).toEqual(['set_symbol'])
    expect(ids('mana_symbol')).toEqual(['set_symbol', 'mana_symbol'])
  })

  it('does not suggest fewer types when there are too many labels', () => {
    const job = printJob({
      selectedSetIds: Array.from({ length: 501 }, (_, i) => `set-${i}`),
      viewMode: 'matrix',
      quantities: {},
      useCustomQuantity: false,
      templateId: null,
      placeholders: 0,
    })
    expect(job.problem?.message).toContain(
      'Reduce the number of sets, rarities or divider letters.'
    )
  })
})
