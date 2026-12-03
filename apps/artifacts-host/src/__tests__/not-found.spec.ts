import { describe, expect, test } from 'bun:test'

import { handleRequest } from '../host'
import { artifactNotFoundHtml, deploymentNotFoundHtml } from '../pages'
import type { StoredObject } from '../route-object'
import { staticResponse } from '../static-serve'
import { fakeBucketOf, storedObjectOf } from './fake-bucket'
import { envOf, stubsOf } from './host-fixtures'

const DOMAIN = 'byatlas.site'

const noObject = async (): Promise<StoredObject | null> => null

const staticWith = async ({
  path,
  method = 'GET',
  serve = { spa: false },
  fetchObject = noObject,
}: {
  path: string
  method?: string
  serve?: { spa: boolean; notFound?: string }
  fetchObject?: (key: string) => Promise<StoredObject | null>
}): Promise<Response> =>
  staticResponse({
    request: new Request(`https://abc.${DOMAIN}${path}`, { method }),
    subdomain: 'abc',
    version: 1,
    serve,
    fetchObject,
  })

describe('a deployment that is not there', () => {
  test('answers the atlas artifact page when no route object exists', async () => {
    const response = await handleRequest({
      request: new Request(`https://abc.${DOMAIN}/`),
      env: envOf({ bucket: fakeBucketOf() }),
      stubs: stubsOf(),
    })

    const html = await response.text()
    expect(response.status).toBe(404)
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    expect(html).toContain('Artifact not found')
    expect(html).toContain('abc.byatlas.site')
    expect(html).not.toContain('does not exist on this artifact')
  })

  test('answers the atlas artifact page for a host that names no subdomain', async () => {
    const response = await handleRequest({
      request: new Request(`https://${DOMAIN}/`),
      env: envOf({ bucket: fakeBucketOf() }),
      stubs: stubsOf(),
    })

    expect(response.status).toBe(404)
    expect(await response.text()).toContain('Artifact not found')
  })

  test('escapes the host it echoes back', () => {
    const html = artifactNotFoundHtml({ host: '<script>alert(1)</script>' })
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })
})

describe('a missing path inside a deployment that exists', () => {
  test('answers the deployment page, not the atlas one', async () => {
    const response = await staticWith({ path: '/nope' })

    const html = await response.text()
    expect(response.status).toBe(404)
    expect(html).toContain('does not exist on this artifact')
    expect(html).not.toContain('Artifact not found')
  })

  test('keeps the deployment page off any cache', async () => {
    const response = await staticWith({ path: '/nope' })

    expect(response.headers.get('Cache-Control')).toContain('no-store')
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
  })

  test('sends no body on HEAD', async () => {
    const response = await staticWith({ path: '/nope', method: 'HEAD' })

    expect(response.status).toBe(404)
    expect(response.body).toBeNull()
  })

  test('serves the deployment own not-found file when it declares one', async () => {
    const response = await staticWith({
      path: '/nope',
      serve: { spa: false, notFound: '404.html' },
      fetchObject: async (key) =>
        key.endsWith('404.html') ? storedObjectOf('<h1>custom missing</h1>') : null,
    })

    expect(response.status).toBe(404)
    expect(await response.text()).toContain('custom missing')
  })
})

describe('the pages themselves', () => {
  test('the deployment page carries no atlas branding', () => {
    const html = deploymentNotFoundHtml()
    expect(html).toContain('Not Found')
    expect(html.toLowerCase()).not.toContain('atlas')
  })
})
