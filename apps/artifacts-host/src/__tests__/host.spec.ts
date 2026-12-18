import { describe, expect, test } from 'bun:test'

import { handleRequest } from '../host'
import { STORAGE_SCRIPT_CACHE_CONTROL, STORAGE_SCRIPT_TAG } from '../storage-script'
import {
  APP_JS,
  bucketFor,
  envOf,
  filesOf,
  fixtureOf,
  HOST,
  HTML,
  keyOf,
  loaderOf,
  requestOf,
  routeKey,
  stubsFor,
  stubsOf,
  VERSION,
  type ServeOptions,
} from './host-fixtures'
import { fakeBucketOf } from './fake-bucket'

const WORKER_ROUTE = { runtime: 'worker', worker: { main: '_worker/worker.js' } } as const

const serve = async (options: ServeOptions = {}): Promise<Response> => {
  const bucket = bucketFor(options)
  const loader = options.loader
  return handleRequest({
    request: requestOf(options),
    env: envOf({ bucket, ...(loader === undefined ? {} : { loader }) }),
    stubs: stubsFor(options),
  })
}

describe('artifact host', () => {
  test('answers 503 with no-store when the bucket binding is absent', async () => {
    const response = await handleRequest({
      request: requestOf(),
      env: { ARTIFACT_DOMAIN: 'byatlas.site' },
      stubs: stubsOf(),
    })

    expect(response.status).toBe(503)
    expect(await response.text()).toBe('artifact host is not configured')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  })

  test('serves the document with the storage script injected', async () => {
    const response = await serve()

    expect(response.status).toBe(200)
    const body = await response.text()
    expect(body).toContain(STORAGE_SCRIPT_TAG)
    expect(body).toContain('<title>dashboard</title>')
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe('no-cache')
  })

  test('serves a hashed asset untouched and immutable', async () => {
    const response = await serve({ path: '/assets/app-1a2b3c4d.js' })

    expect(response.status).toBe(200)
    expect(await response.text()).toBe(APP_JS)
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
  })

  test('answers 304 against the injected etag', async () => {
    const bucket = bucketFor()
    const first = await serve({ bucket })
    const etag = first.headers.get('etag') ?? ''
    await first.body?.cancel()

    const response = await serve({ bucket, headers: { 'if-none-match': etag } })

    expect(etag).toContain('-atlas')
    expect(response.status).toBe(304)
    expect(response.headers.get('etag')).toBe(etag)
  })

  test('answers 200 when If-None-Match names the stored etag', async () => {
    const bucket = fakeBucketOf(filesOf())
    const stored = await bucket.get(keyOf('index.html'))
    const storedEtag = stored?.httpEtag ?? ''
    await stored?.body.cancel()

    const response = await serve({ bucket, headers: { 'if-none-match': storedEtag } })

    expect(response.status).toBe(200)
    expect(await response.text()).toContain(STORAGE_SCRIPT_TAG)
  })

  test('answers the atlas not-found page for an unknown artifact', async () => {
    const response = await serve({ route: null })

    expect(response.status).toBe(404)
    expect(await response.text()).toContain('Artifact not found')
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  test('answers a json 404 for a storage request on an unknown artifact', async () => {
    const response = await serve({ route: null, path: '/_atlas/storage' })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'artifact not found' })
  })

  test('answers 404 without reading the store for a nested host', async () => {
    const bucket = fakeBucketOf(filesOf())
    const response = await handleRequest({
      request: requestOf({ host: 'a.dashboard.byatlas.site' }),
      env: envOf({ bucket }),
      stubs: stubsOf(),
    })

    expect(response.status).toBe(404)
    expect(bucket.gets).toEqual([])
  })

  test('rejects POST on a static artifact before resolving files', async () => {
    const bucket = fakeBucketOf(filesOf())
    const response = await serve({ bucket, method: 'POST' })

    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, HEAD')
    expect(bucket.gets).toEqual([routeKey])
  })

  test('serves a route object written before runtime existed', async () => {
    const legacy = JSON.stringify({
      artifactId: 'art_1',
      subdomain: 'k7f2m9qxabcd',
      name: 'Dashboard',
      version: VERSION,
      serve: { spa: false },
    })
    const bucket = fakeBucketOf({ ...filesOf(), [routeKey]: legacy })
    const response = await serve({ bucket })

    expect(response.status).toBe(200)
  })

  test('serves the storage script with a short cache', async () => {
    const response = await serve({ path: '/_atlas/storage.js' })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/javascript; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe(STORAGE_SCRIPT_CACHE_CONTROL)
    expect(await response.text()).toContain('window.atlas.storage')
  })

  test('serves the realtime client with the storage script', async () => {
    const response = await serve({ path: '/_atlas/storage.js' })

    expect(await response.text()).toContain('atlas.realtime = { join: join }')
  })

  test('answers a json 404 for an unknown atlas path', async () => {
    const response = await serve({ path: '/_atlas/unknown' })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not found' })
  })

  test('never serves a file under _worker as a static file', async () => {
    const bucket = fakeBucketOf({
      ...filesOf({ files: [fixtureOf({ path: '_worker/worker.js', body: 'secret' })] }),
    })
    const response = await serve({ bucket, path: '/_worker/worker.js' })

    expect(response.status).toBe(404)
    expect(await response.text()).toContain('does not exist on this artifact')
  })

  test('answers HEAD with the injected etag and no body', async () => {
    const response = await serve({ method: 'HEAD' })

    expect(response.status).toBe(200)
    expect(response.body).toBeNull()
    expect(response.headers.get('etag')).toContain('-atlas')
  })

  test('keeps nosniff and no-referrer on every answer', async () => {
    const response = await serve()

    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  test('looks the route up by the request subdomain', async () => {
    const bucket = fakeBucketOf(filesOf())
    await serve({ bucket })

    expect(bucket.gets[0]).toBe(`routes/${HOST.split('.')[0]}.json`)
    expect(HTML).toContain('dashboard')
  })

  test('routes a worker artifact to the loader and injects the script', async () => {
    const loader = loaderOf()
    const response = await serve({ route: WORKER_ROUTE, loader })

    expect(response.status).toBe(200)
    expect(loader.ids).toEqual([`${'k7f2m9qxabcd'}:v${VERSION}`])
    expect(await response.text()).toContain(STORAGE_SCRIPT_TAG)
  })

  test('lets a worker answer a method a static artifact rejects', async () => {
    const loader = loaderOf({ response: new Response('created', { status: 201 }) })
    const response = await serve({ route: WORKER_ROUTE, loader, method: 'POST' })

    expect(response.status).toBe(201)
    expect(loader.requests).toHaveLength(1)
  })
})
