import { describe, expect, test } from 'bun:test'
import { previewPathOf } from '@dltech/atlas-artifacts'

import { handleRequest } from '../host'
import { PREVIEW_CACHE_CONTROL, PREVIEW_CONTENT_TYPE, PREVIEW_REQUEST_PATH } from '../preview'
import { ID, VERSION, envOf, requestOf, routeBodyOf, routeKey, stubsOf } from './host-fixtures'
import { fakeBucketOf, type FakeBucket } from './fake-bucket'

const PREVIEW_BODY = 'fake-jpeg-bytes'
const CURRENT_PREVIEW_KEY = previewPathOf({ id: ID, version: VERSION })

const bucketWithPreview = ({
  previewKey = CURRENT_PREVIEW_KEY,
  route = {},
  extra = {},
}: {
  previewKey?: string
  route?: Parameters<typeof routeBodyOf>[0]
  extra?: Record<string, string>
} = {}): FakeBucket =>
  fakeBucketOf({
    [routeKey]: routeBodyOf(route),
    [previewKey]: PREVIEW_BODY,
    ...extra,
  })

const servePreview = async ({
  bucket,
  method = 'GET',
}: {
  bucket: FakeBucket
  method?: string
}): Promise<Response> =>
  handleRequest({
    request: requestOf({ path: PREVIEW_REQUEST_PATH, method }),
    env: envOf({ bucket }),
    stubs: stubsOf(),
  })

describe('artifact preview', () => {
  test('serves the current preview as a non-immutable JPEG with an etag', async () => {
    const response = await servePreview({ bucket: bucketWithPreview() })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe(PREVIEW_CONTENT_TYPE)
    expect(PREVIEW_CONTENT_TYPE).toBe('image/jpeg')
    expect(response.headers.get('cache-control')).toBe(PREVIEW_CACHE_CONTROL)
    expect(PREVIEW_CACHE_CONTROL).toBe('no-cache')
    expect(response.headers.get('etag')).toBeTruthy()
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await response.text()).toBe(PREVIEW_BODY)
  })

  test('answers HEAD with the headers and no body', async () => {
    const response = await servePreview({ bucket: bucketWithPreview(), method: 'HEAD' })

    expect(response.status).toBe(200)
    expect(response.body).toBeNull()
    expect(response.headers.get('content-type')).toBe(PREVIEW_CONTENT_TYPE)
    expect(response.headers.get('etag')).toBeTruthy()
  })

  test('reads the preview of the live version, never the page', async () => {
    const bucket = bucketWithPreview({
      extra: { [`artifacts/${ID}/_route/v${VERSION}/index.html`]: 'page' },
    })

    await servePreview({ bucket })

    expect(bucket.gets).toEqual([routeKey, CURRENT_PREVIEW_KEY])
  })

  test('answers a no-store json 404 when the preview is missing', async () => {
    const bucket = fakeBucketOf({ [routeKey]: routeBodyOf() })

    const response = await servePreview({ bucket })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'preview not found' })
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
  })

  test('ignores a stale preview of an older version', async () => {
    const bucket = bucketWithPreview({
      previewKey: previewPathOf({ id: ID, version: VERSION - 1 }),
    })

    const response = await servePreview({ bucket })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'preview not found' })
  })

  test('serves the preview of a worker artifact without dispatching the worker', async () => {
    const bucket = bucketWithPreview({
      route: { runtime: 'worker', worker: { main: '_worker/worker.js' } },
    })

    const response = await servePreview({ bucket })

    expect(response.status).toBe(200)
    expect(await response.text()).toBe(PREVIEW_BODY)
  })

  test('rejects a method other than GET or HEAD', async () => {
    const response = await servePreview({ bucket: bucketWithPreview(), method: 'POST' })

    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, HEAD')
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  test('answers a json 404 for a preview on an unknown artifact', async () => {
    const bucket = fakeBucketOf({})

    const response = await servePreview({ bucket })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'artifact not found' })
  })
})
