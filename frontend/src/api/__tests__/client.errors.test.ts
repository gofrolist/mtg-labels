import { describe, it, expect, vi, afterEach } from 'vitest'
import { ApiError, customFetch, generatePDF } from '../client'

function mockFetchError(status: number, body: unknown, statusText = 'Bad Request') {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: false,
      status,
      statusText,
      json: async () => {
        if (body === undefined) throw new SyntaxError('Unexpected end of JSON input')
        return body
      },
    })
  )
}

const pdfOptions = {
  setIds: ['s1'],
  template: 'avery5160',
  placeholders: 0,
  viewMode: 'sets' as const,
}

describe('API error messages', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('generatePDF surfaces the detail from the backend error envelope', async () => {
    mockFetchError(400, {
      error: { type: 'HTTPException', status_code: 400, detail: 'Too many label items.' },
    })
    const error = await generatePDF(pdfOptions).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(400)
    expect((error as ApiError).message).toBe('Too many label items.')
  })

  it('customFetch surfaces the detail from the backend error envelope', async () => {
    mockFetchError(429, {
      error: { type: 'RateLimited', status_code: 429, detail: 'Too many requests.' },
    })
    await expect(customFetch('/api/sets')).rejects.toThrow('Too many requests.')
  })

  it('explains a failed connection in plain words', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(generatePDF(pdfOptions)).rejects.toThrow(/^Can't reach the server/)
    await expect(customFetch('/api/sets')).rejects.toThrow(/^Can't reach the server/)
  })

  it('explains a connection lost while the PDF downloads', async () => {
    const blob = vi.fn().mockRejectedValue(new TypeError('network error'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, blob }))
    await expect(generatePDF(pdfOptions)).rejects.toThrow(/^Can't reach the server/)
  })

  it('passes an aborted request on unchanged', async () => {
    const aborted = new DOMException('Aborted', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(aborted))
    await expect(customFetch('/api/sets')).rejects.toBe(aborted)
  })

  it('accepts a top-level detail', async () => {
    mockFetchError(400, { detail: 'Plain detail.' })
    await expect(generatePDF(pdfOptions)).rejects.toThrow('Plain detail.')
  })

  it('falls back to the status text when the body is not JSON', async () => {
    mockFetchError(502, undefined, 'Bad Gateway')
    await expect(generatePDF(pdfOptions)).rejects.toThrow('Bad Gateway')
  })

  it('ignores a non-string detail', async () => {
    // Over HTTP/2 statusText is empty, so the generic message is the last resort.
    mockFetchError(422, { error: { detail: [{ loc: ['body'] }] } }, '')
    await expect(generatePDF(pdfOptions)).rejects.toThrow('Failed to generate PDF')
  })
})
