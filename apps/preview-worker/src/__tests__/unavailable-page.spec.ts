import { describe, expect, it } from 'bun:test'

import { previewUnavailablePage } from '../unavailable-page'

const HOST = 'https://3000-abcdefghij.byatlas.dev'

const pageOf = async (path: string): Promise<{ response: Response; text: string }> => {
  const response = previewUnavailablePage({ url: `${HOST}${path}` })
  return { response, text: await response.text() }
}

const retryHrefOfPage = (text: string): string => {
  const match = /<a href="([^"]*)">Retry<\/a>/.exec(text)
  if (!match?.[1]) throw new Error('Retry link not found')
  return match[1].replaceAll('&amp;', '&')
}

describe('preview unavailable page', () => {
  it('answers 503 with no store and no automatic reload', async () => {
    const { response, text } = await pageOf('/')
    expect(response.status).toBe(503)
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('retry-after')).toBeNull()
    expect(text).not.toContain('http-equiv="refresh"')
    expect(text).not.toContain('reloads itself')
  })

  it('says the preview is unavailable without claiming a start or a stop', async () => {
    const { text } = await pageOf('/')
    expect(text).toContain('<title>Preview unavailable</title>')
    expect(text).toContain('<h1>Preview unavailable</h1>')
    expect(text).toContain('cannot reach the preview server')
    expect(text).toContain('session can still be running')
    expect(text).not.toContain('is starting')
    expect(text).not.toContain('stopped')
  })

  it('keeps the reporting marker for wake telemetry', async () => {
    const { text } = await pageOf('/')
    expect(text).toContain('<html lang="en" data-atlas-preview-starting>')
  })

  it('retries the same path and query', async () => {
    const { text } = await pageOf('/dashboard?tab=logs&range=7d')
    expect(text).toContain(`href="${HOST}/dashboard?tab=logs&amp;range=7d"`)
    expect(text).toContain('>Retry<')
  })

  it('keeps the preview origin when the path starts with two slashes', async () => {
    const { text } = await pageOf('//example.com/keep?tab=one&range=two')
    const href = retryHrefOfPage(text)
    expect(href).toBe(`${HOST}//example.com/keep?tab=one&range=two`)
    expect(new URL(href, `${HOST}/`).origin).toBe(HOST)
  })

  it('escapes and preserves unusual request characters', async () => {
    const { text } = await pageOf('/a%20b?q=%3Cscript%3E&x="y"')
    expect(text).toContain(`href="${HOST}/a%20b?q=%3Cscript%3E&amp;x=%22y%22"`)
    expect(text).not.toContain('<script>')
  })
})
