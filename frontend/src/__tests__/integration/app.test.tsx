/**
 * App-level behaviour as a user sees it: counts, select-all, search, empty
 * states and tab switching. Pins App's wiring so its logic can move into hooks
 * and helpers without changing what renders.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from '../../App'

vi.mock('@vercel/analytics/react', () => ({ Analytics: () => null }))
vi.mock('@vercel/speed-insights/react', () => ({ SpeedInsights: () => null }))

const SETS = [
  { id: 'a', name: 'Alpha Set', code: 'alp', set_type: 'expansion', card_count: 250 },
  { id: 'b', name: 'Beta Set', code: 'bet', set_type: 'expansion', card_count: 250 },
  { id: 'c', name: 'Gamma Core', code: 'gam', set_type: 'core', card_count: 250 },
].map(s => ({ released_at: '2024-01-01', icon_svg_uri: null, scryfall_uri: null, ...s }))

const CARD_TYPES = { White: ['Creature', 'Instant'], Blue: ['Creature'] }

function stubApi(sets: unknown[] = SETS) {
  const body = (url: string): unknown =>
    url.includes('/api/sets') ? sets : url.includes('/api/card-types') ? CARD_TYPES : {}
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => body(url),
    }))
  )
}

function storeSelection(selectedSetIds: string[]) {
  localStorage.setItem('mtg-label-selection-state', JSON.stringify({ selectedSetIds }))
}

function renderApp() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  )
  return userEvent.setup()
}

const counter = () => screen.getByText(/labels? \/ \d+ pages?/)
// The header renders its search box (and template badge) in both the desktop
// and the mobile layout; either copy drives the same state.
const searchBox = () => screen.getAllByRole('textbox', { name: 'Search sets' })[0]

describe('App', () => {
  beforeEach(() => {
    localStorage.clear()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('counts labels and pages as sets are selected and deselected', async () => {
    stubApi()
    const user = renderApp()
    await screen.findByText('expansion', { exact: false })
    expect(counter()).toHaveTextContent('0 labels / 0 pages')

    await user.click(screen.getByRole('button', { name: 'Select All' }))
    expect(counter()).toHaveTextContent('3 labels / 1 page')

    await user.click(screen.getByRole('button', { name: 'Deselect All' }))
    expect(counter()).toHaveTextContent('0 labels / 0 pages')
  })

  it('searches sets and offers to clear a search with no results', async () => {
    stubApi()
    const user = renderApp()
    await screen.findByText('expansion', { exact: false })
    const search = searchBox()

    await user.type(search, 'alp')
    expect(await screen.findByText('(1 set found)')).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'zzz')
    expect(await screen.findByText('No sets found')).toBeInTheDocument()
    const emptyState = screen.getByText('No sets found').parentElement!
    await user.click(within(emptyState).getByRole('button', { name: 'Clear search' }))
    expect(search).toHaveValue('')
    expect(screen.queryByText('No sets found')).not.toBeInTheDocument()
  })

  it('Select All during a search adds the matches and keeps the rest of the selection', async () => {
    stubApi()
    const user = renderApp()
    await screen.findByText('expansion', { exact: false })
    const search = searchBox()

    await user.type(search, 'alp')
    await user.click(await screen.findByRole('button', { name: 'Select All' }))
    await user.clear(search)
    await user.type(search, 'gam')
    await screen.findByText('(1 set found)')
    await user.click(screen.getByRole('button', { name: 'Select All' }))
    expect(counter()).toHaveTextContent('2 labels / 1 page')

    // Deselect All while searching removes only the matches.
    await user.click(screen.getByRole('button', { name: 'Deselect All' }))
    expect(counter()).toHaveTextContent('1 label / 1 page')
  })

  it('Select All on the Types tab acts on the search matches only', async () => {
    stubApi()
    const user = renderApp()
    await screen.findByText('expansion', { exact: false })
    await user.click(screen.getByRole('button', { name: /Types/ }))
    await screen.findByText('White')
    const search = searchBox()

    await user.type(search, 'inst')
    await screen.findByText('(1 types found)')
    await user.click(screen.getByRole('button', { name: 'Select All' }))
    expect(counter()).toHaveTextContent('1 label / 1 page')

    await user.clear(search)
    await user.type(search, 'creature')
    await screen.findByText('(2 types found)')
    expect(screen.getByRole('button', { name: 'Select All' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Select All' }))
    expect(counter()).toHaveTextContent('3 labels / 1 page')

    await user.click(screen.getByRole('button', { name: 'Deselect All' }))
    expect(counter()).toHaveTextContent('1 label / 1 page')
  })

  it('shows a reset action when the set filter hides every set', async () => {
    stubApi(SETS.map(s => ({ ...s, card_count: 1 })))
    renderApp()
    expect(await screen.findByText('No sets match your filters')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset filters to defaults' })).toBeInTheDocument()
  })

  it('counts, selects and searches card types on the Types tab', async () => {
    stubApi()
    const user = renderApp()
    await screen.findByText('expansion', { exact: false })
    await user.click(screen.getByRole('button', { name: /Types/ }))
    expect(await screen.findByText('White')).toBeInTheDocument()
    expect(counter()).toHaveTextContent('0 labels / 0 pages')

    await user.click(screen.getByRole('button', { name: 'Select All' }))
    expect(counter()).toHaveTextContent('3 labels / 1 page')
    expect(screen.getByRole('button', { name: 'Deselect All' })).toBeInTheDocument()

    await user.type(searchBox(), 'zzz')
    expect(await screen.findByText('No types found')).toBeInTheDocument()
  })

  it('carries the set selection into the Matrix tab totals', async () => {
    stubApi()
    const user = renderApp()
    await screen.findByText('expansion', { exact: false })
    await user.click(screen.getByRole('button', { name: 'Select All' }))
    await user.click(screen.getByRole('button', { name: /Matrix/ }))
    expect(counter()).toHaveTextContent('3 labels / 1 page')
    expect(screen.queryByRole('button', { name: 'Select All' })).not.toBeInTheDocument()
  })

  it('shows selected sets the filters hide and deselects them', async () => {
    stubApi([...SETS, { ...SETS[0], id: 'p', name: 'Promo Set', code: 'pro', set_type: 'promo' }])
    storeSelection(['a', 'p'])
    const user = renderApp()
    const notice = await screen.findByText(/1 selected set is hidden by your filters/)
    expect(counter()).toHaveTextContent('2 labels / 1 page')

    await user.click(screen.getByRole('button', { name: 'Deselect it' }))
    expect(notice).not.toBeInTheDocument()
    expect(counter()).toHaveTextContent('1 label / 1 page')
  })

  it('leaves out a stored set that no longer exists', async () => {
    stubApi()
    storeSelection(['gone', 'a'])
    renderApp()
    expect(await screen.findByRole('checkbox', { name: /Alpha Set/ })).toBeChecked()
    expect(counter()).toHaveTextContent('1 label / 1 page')
    expect(screen.queryByText(/hidden by your filters/)).not.toBeInTheDocument()
  })

  it('prints sets in the order of the list, not the order they were ticked in', async () => {
    stubApi()
    storeSelection(['c', 'b', 'a'])
    const user = renderApp()
    await screen.findByRole('checkbox', { name: /Alpha Set/ })
    await user.click(screen.getAllByRole('button', { name: 'PDF' })[0])

    const call = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes('/generate-pdf'))
    expect((call?.[1]?.body as FormData).getAll('set_ids')).toEqual(['a', 'b', 'c'])
  })

  it('sends the edited and default set names with the PDF request', async () => {
    const commander = { ...SETS[0], id: 'd', name: 'Delta Commander', code: 'dlc' }
    stubApi([...SETS, { ...commander, set_type: 'commander' }])
    storeSelection(['a', 'b', 'd'])
    const user = renderApp()
    await user.click(await screen.findByRole('button', { name: 'Expansion' }))
    await user.click(screen.getByRole('button', { name: 'Rename Alpha Set' }))
    await user.keyboard('First{Enter}')
    await user.click(screen.getAllByRole('button', { name: 'PDF' })[0])

    const call = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes('/generate-pdf'))
    const body = call?.[1]?.body as FormData
    expect(body.getAll('set_ids')).toEqual(expect.arrayContaining(['a', 'b', 'd']))
    expect(JSON.parse(body.get('set_names') as string)).toEqual({ a: 'First', d: 'CMDR Delta' })
  })

  it('keeps the collapsed mobile menu out of the tab order until it is opened', async () => {
    stubApi()
    const user = renderApp()
    await screen.findByText('expansion', { exact: false })
    // The mobile copy of the search box is the last one, inside the menu panel.
    const menuSearch = () => {
      const boxes = screen.getAllByRole('textbox', { name: 'Search sets', hidden: true })
      return boxes[boxes.length - 1]
    }
    expect(menuSearch().closest('[inert]')).not.toBeNull()

    await user.click(screen.getByRole('button', { name: 'Toggle menu' }))
    expect(menuSearch().closest('[inert]')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Toggle menu' }))
    expect(menuSearch().closest('[inert]')).not.toBeNull()
  })

  it('loads the sets on Try again after the connection failed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const user = renderApp()
    expect(await screen.findByText(/Can't reach the server/)).toBeInTheDocument()

    stubApi()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/expansion/i)).toBeInTheDocument()
    expect(screen.queryByText(/Can't reach the server/)).not.toBeInTheDocument()

    // The card types failed along with the sets, and come back with them.
    await user.click(screen.getByRole('button', { name: /Types/ }))
    expect(await screen.findByText('White')).toBeInTheDocument()
  })

  it('shows the selected template in the header', async () => {
    stubApi()
    renderApp()
    await screen.findByText('expansion', { exact: false })
    expect(screen.getAllByText('Avery 5160/8460').length).toBeGreaterThan(0)
  })

  it('renames a set, finds it by either name and resets it', async () => {
    stubApi()
    const user = renderApp()
    await user.click(await screen.findByRole('button', { name: 'Expansion' }))
    await user.click(screen.getByRole('button', { name: 'Rename Alpha Set' }))
    await user.keyboard('First{Enter}')
    expect(screen.getByRole('checkbox', { name: /First/ })).toBeInTheDocument()

    const search = searchBox()
    for (const query of ['first', 'alpha']) {
      await user.clear(search)
      await user.type(search, query)
      expect(await screen.findByText('(1 set found)')).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: /First/ })).toBeInTheDocument()
    }

    await user.click(screen.getByRole('button', { name: 'Reset First' }))
    expect(screen.getByRole('checkbox', { name: 'Alpha Set' })).toBeInTheDocument()
  })

  // A search that matches only the name the user gave, so changing it hides the row.
  async function searchRenamedSet() {
    stubApi()
    const user = renderApp()
    await user.click(await screen.findByRole('button', { name: 'Expansion' }))
    await user.click(screen.getByRole('button', { name: 'Rename Alpha Set' }))
    await user.keyboard('First{Enter}')
    await user.type(searchBox(), 'first')
    await screen.findByText('(1 set found)')
    return user
  }
  const row = () => screen.queryByRole('checkbox', { name: /First|Second/ })

  it('moves focus to the page when a rename hides the row', async () => {
    const user = await searchRenamedSet()
    await user.click(screen.getByRole('button', { name: 'Rename First' }))
    await user.keyboard('Second{Enter}')
    expect(row()).not.toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('moves focus to the page when a reset hides the row', async () => {
    const user = await searchRenamedSet()
    await user.click(screen.getByRole('button', { name: 'Reset First' }))
    expect(row()).not.toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('leaves focus where it went when saving by blur hides the row', async () => {
    const user = await searchRenamedSet()
    await user.click(screen.getByRole('button', { name: 'Rename First' }))
    await user.keyboard('Second')
    await user.click(searchBox())
    expect(row()).not.toBeInTheDocument()
    expect(searchBox()).toHaveFocus()
  })
})
