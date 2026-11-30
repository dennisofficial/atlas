import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { startHttpApp, type RunningHttpApp } from './http-app'

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const LOGO_LIMIT_BYTES = 100 * 1024

describe('the oauth client metadata routes', () => {
  let app: RunningHttpApp

  beforeAll(async () => {
    app = await startHttpApp()
  })

  afterAll(async () => {
    await app.close()
  })

  it('serves the client metadata document as json named by its public url', async () => {
    const response = await fetch(`${app.url}/oauth/client-metadata.json`)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toStartWith('application/json')
    expect(response.headers.get('cache-control')).toBe('public, max-age=300')
    const document = (await response.json()) as Record<string, unknown>
    expect(document['client_id']).toBe('https://api.byatlas.io/oauth/client-metadata.json')
    expect(document['redirect_uris']).toEqual(['https://api.byatlas.io/mcp-oauth/callback'])
  })

  it('serves the logo the document names as a png under 100 KB', async () => {
    const response = await fetch(`${app.url}/oauth/atlas-logo.png`)
    const bytes = new Uint8Array(await response.arrayBuffer())

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect([...bytes.slice(0, PNG_SIGNATURE.length)]).toEqual(PNG_SIGNATURE)
    expect(bytes.byteLength).toBeLessThan(LOGO_LIMIT_BYTES)
  })
})
