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

const RESPONSES: Record<string, unknown> = {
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

  async install(page: Page) {
    await page.context().route('https://api.invalid/**', async route => {
      if (this.down) return route.abort('internetdisconnected')

      const headers = { 'access-control-allow-origin': '*' }
      const { pathname } = new URL(route.request().url())
      if (pathname === '/generate-pdf') {
        this.pdfRequests.push(await formData(route.request()))
        return route.fulfill({ headers, contentType: 'application/pdf', body: PDF_BODY })
      }
      const json = RESPONSES[pathname]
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
    async ({ page }, use) => {
      const api = new FakeApi()
      await api.install(page)
      await use(api)
    },
    { auto: true },
  ],
})

export { expect }
