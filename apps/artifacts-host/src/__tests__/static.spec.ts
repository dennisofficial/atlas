import { describe, expect, test } from 'bun:test'

import { createObjectFetcher } from '../route-object'
import { deploymentNotFound, staticResponse } from '../static-serve'
import { STORAGE_SCRIPT_TAG } from '../storage-script'
import {
  APP_JS,
  DOCS_HTML,
  keyOf,
  MISSING_HTML,
  requestOf,
  STYLE_CSS,
  VERSION,
  WORKER_JS,
} from './host-fixtures'
import { fakeBucketOf } from './fake-bucket'

type StaticOptions = {
  path?: string
  method?: string
  headers?: Record<string, string>
  version?: number
  serve?: { spa: boolean; notFound?: string }
  files?: Record<string, string>
}

const staticOf = async ({
  path = '/',
  method = 'GET',
  headers,
  version = VERSION,
  serve = { spa: false },
  files = {},
}: StaticOptions = {}): Promise<Response> => {
  const bucket = fakeBucketOf(files)
  return staticResponse({
    request: requestOf({ path, method, ...(headers === undefined ? {} : { headers }) }),
    subdomain: 'k7f2m9qxabcd',
    version,
    serve,
    fetchObject: createObjectFetcher(bucket),
  })
}

const indexFile = (path: string, body: string): Record<string, string> => ({
  [keyOf(path)]: body,
})

describe('static serving', () => {
  test('serves the root document with the storage script injected', async () => {
    const response = await staticOf({
      files: indexFile('index.html', '<html><head></head></html>'),
    })

    expect(response.status).toBe(200)
    expect(await response.text()).toBe(`<html><head>${STORAGE_SCRIPT_TAG}</head></html>`)
  })

  test('prepends the script when the document has no head', async () => {
    const response = await staticOf({
      files: indexFile('index.html', '<!doctype html><title>x</title>'),
    })

    expect(await response.text()).toBe(`<!doctype html>${STORAGE_SCRIPT_TAG}<title>x</title>`)
  })

  test('serves a directory index', async () => {
    const response = await staticOf({
      path: '/docs/',
      files: indexFile('docs/index.html', DOCS_HTML),
    })

    expect(response.status).toBe(200)
    expect(await response.text()).toContain('<title>docs</title>')
  })

  test('takes the content type from the served path', async () => {
    const response = await staticOf({
      path: '/style.css',
      files: indexFile('style.css', STYLE_CSS),
    })

    expect(await response.text()).toBe(STYLE_CSS)
    expect(response.headers.get('content-type')).toBe('text/css; charset=utf-8')
  })

  test('serves the version folder it is given', async () => {
    const response = await staticOf({
      version: 7,
      files: { [`artifacts/k7f2m9qxabcd/_route/v7/index.html`]: '<html><head></head></html>' },
    })

    expect(response.status).toBe(200)
  })

  test('serves the SPA shell for a client route', async () => {
    const response = await staticOf({
      path: '/settings/profile',
      serve: { spa: true },
      files: indexFile('index.html', '<html><head></head></html>'),
    })

    expect(response.status).toBe(200)
  })

  test('serves the custom 404 file without an etag or the script', async () => {
    const response = await staticOf({
      path: '/missing.js',
      serve: { spa: false, notFound: '404.html' },
      files: indexFile('404.html', MISSING_HTML),
    })

    expect(response.status).toBe(404)
    expect(await response.text()).toBe(MISSING_HTML)
    expect(response.headers.get('etag')).toBeNull()
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  test('answers the deployment page for a worker path whose file exists', async () => {
    const response = await staticOf({
      path: '/_worker/main.js',
      files: indexFile('_worker/main.js', WORKER_JS),
    })

    expect(response.status).toBe(404)
    expect(await response.text()).toContain('does not exist on this artifact')
  })

  test('refuses a not-found file that sits under the worker folder', async () => {
    const response = await staticOf({
      path: '/missing.js',
      serve: { spa: false, notFound: '_worker/main.js' },
      files: indexFile('_worker/main.js', WORKER_JS),
    })

    expect(response.status).toBe(404)
    const html = await response.text()
    expect(html).toContain('does not exist on this artifact')
    expect(html).not.toContain(WORKER_JS)
  })

  test('answers the deployment not-found page when nothing matches', async () => {
    const response = await staticOf({ path: '/missing.js' })

    expect(response.status).toBe(404)
    expect(await response.text()).toContain('does not exist on this artifact')
  })

  test('answers 404 without touching the store for a traversal path', async () => {
    const response = await staticOf({ path: '/assets%5c..%5c..%5csecret' })

    expect(response.status).toBe(404)
    expect(await response.text()).toContain('does not exist on this artifact')
  })

  test('answers 304 for a wildcard If-None-Match', async () => {
    const response = await staticOf({
      headers: { 'if-none-match': '*' },
      files: indexFile('index.html', '<html><head></head></html>'),
    })

    expect(response.status).toBe(304)
    expect(response.body).toBeNull()
    expect(response.headers.get('cache-control')).toBe('no-cache')
  })

  test('serves the body when If-None-Match names another etag', async () => {
    const response = await staticOf({
      headers: { 'if-none-match': '"stale"' },
      files: indexFile('index.html', '<html><head></head></html>'),
    })

    expect(response.status).toBe(200)
    expect(await response.text()).toContain(STORAGE_SCRIPT_TAG)
  })

  test('answers HEAD on a css file with headers and no body', async () => {
    const response = await staticOf({
      method: 'HEAD',
      path: '/style.css',
      files: indexFile('style.css', STYLE_CSS),
    })

    expect(response.status).toBe(200)
    expect(response.body).toBeNull()
    expect(response.headers.get('content-type')).toBe('text/css; charset=utf-8')
  })

  test('answers HEAD on a missing path without a body', async () => {
    const response = await staticOf({ method: 'HEAD', path: '/missing.js' })

    expect(response.status).toBe(404)
    expect(response.body).toBeNull()
  })

  test('exports the deployment page for the worker assets binding', async () => {
    const response = deploymentNotFound({ request: requestOf({ path: '/x' }) })

    expect(response.status).toBe(404)
    expect(await response.text()).toContain('does not exist on this artifact')
  })

  test('serves a hashed asset with immutable caching', async () => {
    const response = await staticOf({
      path: '/assets/app-1a2b3c4d.js',
      files: indexFile('assets/app-1a2b3c4d.js', APP_JS),
    })

    expect(await response.text()).toBe(APP_JS)
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
  })

  test('reads a file from the given version only', async () => {
    const response = await staticOf({
      version: 2,
      files: { [keyOf('index.html')]: '<html><head></head></html>' },
    })

    expect(response.status).toBe(404)
    expect(response.headers.get('etag')).toBeNull()
  })
})
