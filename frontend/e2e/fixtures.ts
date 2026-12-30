import { test as base, expect, type Page, type Request } from '@playwright/test'

const set = (id: string, name: string, set_type: string) => ({
  id,
  name,
  code: id,
  set_type,
  card_count: 250,
  released_at: '2024-01-01',
  icon_svg_uri: null,
  scryfall_uri: null,
})

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1z"/></svg>'

/** What the Pokémon backend answers, for its made-up sets. It has no card types to ask for. */
const POKEMON_RESPONSES: Record<string, unknown> = {
  '/api/sets': [
    { ...set('new', 'New Set', 'Scarlet & Violet'), code: 'NEW' },
    { ...set('kit', 'Tiny Kit', 'Other'), code: 'KIT', card_count: 5 },
  ],
  '/api/set-icons': {
    icons: [SVG],
    sets: { new: 0, kit: 0 },
    rarities: { common: SVG, 'ultra-rare': SVG },
  },
}

const MTG_RESPONSES: Record<string, unknown> = {
  '/api/sets': [
    set('alp', 'Alpha Set', 'expansion'),
    set('bet', 'Beta Set', 'expansion'),
    set('gam', 'Gamma Core', 'core'),
  ],
  '/api/card-types': { White: ['Creature', 'Instant'], Blue: ['Creature'] },
  '/api/set-icons': { icons: [], sets: {} },
}

export const PDF_BODY = '%PDF-1.4 fake'

/** The backend, faked in the browser. */
export class FakeApi {
  /** While true, every request fails as it does without a connection. */
  down = false
  /** The form fields of each PDF request that got through. */
  readonly pdfRequests: FormData[] = []

  constructor(private readonly responses: Record<string, unknown>) {}

  async install(page: Page) {
    await page.context().route('https://api.invalid/**', async route => {
      if (this.down) return route.abort('internetdisconnected')

      const headers = { 'access-control-allow-origin': '*' }
      const { pathname } = new URL(route.request().url())
      if (pathname === '/generate-pdf') {
        this.pdfRequests.push(await formData(route.request()))
        return route.fulfill({ headers, contentType: 'application/pdf', body: PDF_BODY })
      }
      const json = this.responses[pathname]
      return json ? route.fulfill({ headers, json }) : route.fulfill({ headers, status: 404 })
    })
  }
}

async function formData(request: Request): Promise<FormData> {
  const body = new Uint8Array(request.postDataBuffer() ?? [])
  const headers = { 'content-type': request.headers()['content-type'] }
  return new Response(body, { headers }).formData()
}

export const test = base.extend<{ api: FakeApi }>({
  // Every test gets it, even one that doesn't ask for it.
  api: [
    async ({ page }, use, testInfo) => {
      const pokemon = testInfo.project.name === 'pokemon'
      const api = new FakeApi(pokemon ? POKEMON_RESPONSES : MTG_RESPONSES)
      await api.install(page)
      await use(api)
    },
    { auto: true },
  ],
})

export { expect }
