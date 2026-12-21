import { describe, expect, test } from 'bun:test'

import { handleRequest } from '../host'
import type { ArtifactHostEnv } from '../env'
import { STORAGE_SCRIPT_TAG } from '../storage-script'
import { HOST_COMPATIBILITY_DATE } from '../worker-runtime'
import {
  bucketOf,
  envOf,
  filesOf,
  fixtureOf,
  ID,
  keyOf,
  loaderOf,
  requestOf,
  stubsOf,
  VERSION,
} from './host-fixtures'
import { fakeBucketOf } from './fake-bucket'

const WORKER_MAIN = { main: '_worker/worker.js' }

const aiEnvOf = (
  bucket: ReturnType<typeof fakeBucketOf>,
  loader: ReturnType<typeof loaderOf>,
): ArtifactHostEnv => ({
  ...envOf({ bucket, loader }),
  ATLAS_API_ORIGIN: 'https://api.test',
  ARTIFACTS_HOST_SECRET: 'host-secret',
})

const withFetch = (
  impl: (input: string | URL | Request, init?: RequestInit) => Promise<Response>,
): (() => void) => {
  const real = globalThis.fetch
  globalThis.fetch = impl as typeof fetch
  return () => {
    globalThis.fetch = real
  }
}

const workerFiles = (): ReturnType<typeof filesOf> => ({
  ...filesOf({
    route: { runtime: 'worker', worker: WORKER_MAIN },
    files: [
      fixtureOf({ path: '_worker/worker.js', body: 'export default {}' }),
      fixtureOf({ path: '_worker/helper.mjs', body: 'export const helper = 1' }),
      fixtureOf({ path: '_worker/state.cjs', body: 'module.exports = {}' }),
      fixtureOf({ path: '_worker/data.json', body: '{"a":1}' }),
      fixtureOf({ path: '_worker/README', body: 'plain text' }),
    ],
  }),
})

const serveWorker = async (
  options: {
    path?: string
    method?: string
    loader?: ReturnType<typeof loaderOf>
    bucket?: ReturnType<typeof fakeBucketOf>
  } = {},
): Promise<Response> => {
  const bucket = options.bucket ?? fakeBucketOf(workerFiles())
  const loader = options.loader ?? loaderOf()
  return handleRequest({
    request: requestOf({
      ...(options.path === undefined ? {} : { path: options.path }),
      ...(options.method === undefined ? {} : { method: options.method }),
    }),
    env: envOf({ bucket, loader }),
    stubs: stubsOf(),
  })
}

describe('worker runtime', () => {
  test('loads the version of the subdomain for a worker route', async () => {
    const loader = loaderOf()
    await serveWorker({ loader })

    expect(loader.ids).toEqual([`${ID}:v${VERSION}`])
  })

  test('builds modules from the worker folder keyed by their served path', async () => {
    const loader = loaderOf()
    await serveWorker({ loader })
    const code = loader.code()

    expect(code?.mainModule).toBe('_worker/worker.js')
    expect(Object.keys(code?.modules ?? {}).sort()).toEqual([
      '_worker/README',
      '_worker/data.json',
      '_worker/helper.mjs',
      '_worker/state.cjs',
      '_worker/worker.js',
    ])
    expect(code?.modules['_worker/worker.js']).toEqual({ js: 'export default {}' })
    expect(code?.modules['_worker/helper.mjs']).toEqual({ js: 'export const helper = 1' })
    expect(code?.modules['_worker/state.cjs']).toEqual({ cjs: 'module.exports = {}' })
    expect(code?.modules['_worker/data.json']).toEqual({ json: { a: 1 } })
    expect(code?.modules['_worker/README']).toEqual({ text: 'plain text' })
  })

  test('passes the host compatibility date and nodejs_compat', async () => {
    const loader = loaderOf()
    await serveWorker({ loader })

    expect(loader.code()?.compatibilityDate).toBe(HOST_COMPATIBILITY_DATE)
    expect(loader.code()?.compatibilityFlags).toEqual(['nodejs_compat'])
  })

  test('gives the worker the storage and asset bindings for its subdomain', async () => {
    const loader = loaderOf()
    const stubs = stubsOf()
    await handleRequest({
      request: requestOf(),
      env: envOf({ bucket: fakeBucketOf(workerFiles()), loader }),
      stubs,
    })

    expect(loader.code()?.env).toEqual({
      STORAGE: { binding: 'storage', subdomain: ID },
      ASSETS: { binding: 'assets', subdomain: ID, version: VERSION },
      REALTIME: { binding: 'realtime', subdomain: ID },
      ARTIFACT: ID,
    })
  })

  test('never hands the worker env the artifacts host secret', async () => {
    const loader = loaderOf()
    const env = {
      ...envOf({ bucket: fakeBucketOf(workerFiles()), loader }),
      ATLAS_API_ORIGIN: 'https://api.byatlas.io',
      ARTIFACTS_HOST_SECRET: 'super-secret',
    }
    await handleRequest({ request: requestOf(), env, stubs: stubsOf() })
    const serialized = JSON.stringify(loader.code()?.env)

    expect(serialized).not.toContain('super-secret')
    expect(serialized).not.toContain('ARTIFACTS_HOST_SECRET')
    expect(serialized).not.toContain('api.byatlas.io')
  })

  test('hands the worker the declared ai env strings and asks the api once', async () => {
    const loader = loaderOf()
    const bucket = fakeBucketOf({
      ...filesOf({
        route: { runtime: 'worker', worker: WORKER_MAIN, ai: { env: ['GATEWAY_KEY'] } },
        files: [fixtureOf({ path: '_worker/worker.js', body: 'export default {}' })],
      }),
    })
    const bodies: unknown[] = []
    const restore = withFetch(async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body)))
      return Response.json({ values: { GATEWAY_KEY: 'gw-key' } })
    })
    try {
      await handleRequest({
        request: requestOf(),
        env: aiEnvOf(bucket, loader),
        stubs: stubsOf(),
      })
      await handleRequest({
        request: requestOf(),
        env: aiEnvOf(bucket, loader),
        stubs: stubsOf(),
      })
    } finally {
      restore()
    }

    expect(loader.code()?.env.GATEWAY_KEY).toBe('gw-key')
    expect(bodies).toEqual([{ action: 'env', subdomain: ID }])
    expect(loader.ids[0]).toMatch(new RegExp(`^${ID}:v${VERSION}:[0-9a-f]{8}$`))
  })

  test('makes no api call for an artifact without ai.env', async () => {
    const loader = loaderOf()
    const restore = withFetch(async () => {
      throw new Error('the api must not be called')
    })
    try {
      await handleRequest({
        request: requestOf(),
        env: envOf({ bucket: fakeBucketOf(workerFiles()), loader }),
        stubs: stubsOf(),
      })
    } finally {
      restore()
    }

    expect(loader.ids).toEqual([`${ID}:v${VERSION}`])
  })

  test('still runs the worker without the vars when the api refuses', async () => {
    const loader = loaderOf()
    const bucket = fakeBucketOf({
      ...filesOf({
        route: { runtime: 'worker', worker: WORKER_MAIN, ai: { env: ['OTHER_KEY'] } },
        files: [fixtureOf({ path: '_worker/worker.js', body: 'export default {}' })],
      }),
    })
    const restore = withFetch(async () => new Response('nope', { status: 500 }))
    try {
      const response = await handleRequest({
        request: requestOf(),
        env: aiEnvOf(bucket, loader),
        stubs: stubsOf(),
      })
      expect(response.status).toBe(200)
    } finally {
      restore()
    }

    expect(loader.code()?.env.OTHER_KEY).toBeUndefined()
  })

  test('injects the storage script into a worker html response', async () => {
    const response = await serveWorker()

    expect(response.status).toBe(200)
    expect(await response.text()).toContain(STORAGE_SCRIPT_TAG)
  })

  test('injects the storage script once when the worker returns already injected html', async () => {
    const loader = loaderOf({
      response: new Response(`<html><head>${STORAGE_SCRIPT_TAG}</head></html>`, {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
    })
    const response = await serveWorker({ loader })

    expect((await response.text()).split(STORAGE_SCRIPT_TAG)).toHaveLength(2)
  })

  test('leaves a non-html worker response alone', async () => {
    const loader = loaderOf({
      response: new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }),
    })
    const response = await serveWorker({ loader })

    expect(await response.text()).toBe('{"ok":true}')
  })

  test('forwards every method to the worker', async () => {
    const loader = loaderOf({ response: new Response(null, { status: 204 }) })
    const response = await serveWorker({ loader, method: 'PATCH' })

    expect(response.status).toBe(204)
  })

  test('keeps /_atlas on the host for a worker artifact', async () => {
    const loader = loaderOf()
    const response = await serveWorker({ loader, path: '/_atlas/storage.js' })

    expect(response.status).toBe(200)
    expect(loader.ids).toEqual([])
  })

  test('answers 503 when the loader binding is absent', async () => {
    const response = await handleRequest({
      request: requestOf(),
      env: envOf({ bucket: fakeBucketOf(workerFiles()) }),
      stubs: stubsOf(),
    })

    expect(response.status).toBe(503)
    expect(await response.text()).toBe('artifact worker runtime is not configured')
  })

  test('serves a route object without a runtime as a static artifact', async () => {
    const bucket = bucketOf()
    const response = await serveWorker({ bucket })

    expect(response.status).toBe(200)
    expect(await response.text()).toContain('<title>dashboard</title>')
  })

  test('passes a wasm module as bytes', async () => {
    const bucket = fakeBucketOf(workerFiles())
    await bucket.put(
      'artifacts/k7f2m9qxabcd/_route/v3/_worker/math.wasm',
      new Uint8Array([0, 97, 115, 109]),
      { httpMetadata: { contentType: 'application/wasm' } },
    )
    const loader = loaderOf()
    await serveWorker({ loader, bucket })

    const module = loader.code()?.modules['_worker/math.wasm']
    if (module === undefined || !('wasm' in module)) throw new Error('no wasm module')
    expect([...new Uint8Array(module.wasm)]).toEqual([0, 97, 115, 109])
  })

  test('serves the worker main from the route object', async () => {
    const bucket = fakeBucketOf({
      ...workerFiles(),
      'routes/k7f2m9qxabcd.json': JSON.stringify({
        artifactId: 'art_1',
        subdomain: ID,
        name: 'Dashboard',
        version: VERSION,
        serve: { spa: false },
        runtime: 'worker',
        worker: { main: '_worker/helper.mjs' },
      }),
    })
    const loader = loaderOf()
    await serveWorker({ loader, bucket })

    expect(loader.code()?.mainModule).toBe('_worker/helper.mjs')
  })

  test('does not read the static route tree for a worker request', async () => {
    const bucket = fakeBucketOf(workerFiles())
    await serveWorker({ bucket })

    expect(bucket.gets).not.toContain(keyOf('index.html'))
  })
})
