import { describe, expect, test } from 'bun:test'

import type { ArtifactHostEnv } from '../env'
import { handleRequest } from '../host'
import { fakeBucketOf, type FakeBucket } from './fake-bucket'
import type { FakeLoader } from './host-fixtures'
import {
  ID,
  VERSION,
  envOf,
  fakeFetchOf,
  filesOf,
  fixtureOf,
  loaderOf,
  requestOf,
  stubsOf,
} from './host-fixtures'

const WORKER_MAIN = { main: '_worker/worker.js' }

const workerBucketOf = (args: { env?: string[] } = {}): FakeBucket =>
  fakeBucketOf(
    filesOf({
      route: {
        runtime: 'worker',
        worker: WORKER_MAIN,
        ...(args.env === undefined ? {} : { ai: { env: args.env } }),
      },
      files: [fixtureOf({ path: '_worker/worker.js', body: 'export default {}' })],
    }),
  )

const aiEnvOf = (args: { bucket: FakeBucket; loader: FakeLoader }): ArtifactHostEnv => ({
  ...envOf({ bucket: args.bucket, loader: args.loader }),
  ATLAS_API_ORIGIN: 'https://api.test',
  ARTIFACTS_HOST_SECRET: 'host-secret',
})

const withFetch = async (args: {
  fetchFn: typeof fetch
  work: () => Promise<void>
}): Promise<void> => {
  const real = globalThis.fetch
  globalThis.fetch = args.fetchFn
  try {
    await args.work()
  } finally {
    globalThis.fetch = real
  }
}

describe('worker ai env', () => {
  test('hands the worker the declared ai env strings and asks the api once', async () => {
    const loader = loaderOf()
    const bucket = workerBucketOf({ env: ['GATEWAY_KEY'] })
    const bodies: unknown[] = []
    const fetchFn = fakeFetchOf({
      impl: async (_input, init) => {
        bodies.push(JSON.parse(String(init?.body)))
        return Response.json({ values: { GATEWAY_KEY: 'gw-key' } })
      },
    })

    await withFetch({
      fetchFn,
      work: async () => {
        await handleRequest({
          request: requestOf(),
          env: aiEnvOf({ bucket, loader }),
          stubs: stubsOf(),
        })
        await handleRequest({
          request: requestOf(),
          env: aiEnvOf({ bucket, loader }),
          stubs: stubsOf(),
        })
      },
    })

    expect(loader.code()?.env.GATEWAY_KEY).toBe('gw-key')
    expect(bodies).toEqual([{ action: 'env', subdomain: ID }])
    expect(loader.ids[0]).toMatch(new RegExp(`^${ID}:v${VERSION}:[0-9a-f]{8}$`))
  })

  test('makes no api call for an artifact without ai.env', async () => {
    const loader = loaderOf()
    const fetchFn = fakeFetchOf({
      impl: async () => {
        throw new Error('the api must not be called')
      },
    })

    await withFetch({
      fetchFn,
      work: async () => {
        await handleRequest({
          request: requestOf(),
          env: envOf({ bucket: workerBucketOf(), loader }),
          stubs: stubsOf(),
        })
      },
    })

    expect(loader.ids).toEqual([`${ID}:v${VERSION}`])
  })

  test('still runs the worker without the vars when the api refuses', async () => {
    const loader = loaderOf()
    const bucket = workerBucketOf({ env: ['OTHER_KEY'] })
    const statuses: number[] = []

    await withFetch({
      fetchFn: fakeFetchOf({ impl: async () => new Response('nope', { status: 500 }) }),
      work: async () => {
        const response = await handleRequest({
          request: requestOf(),
          env: aiEnvOf({ bucket, loader }),
          stubs: stubsOf(),
        })
        statuses.push(response.status)
      },
    })

    expect(statuses).toEqual([200])
    expect(loader.code()?.env.OTHER_KEY).toBeUndefined()
  })

  test('never hands the worker env the artifacts host secret', async () => {
    const loader = loaderOf()
    const env = {
      ...envOf({ bucket: workerBucketOf(), loader }),
      ATLAS_API_ORIGIN: 'https://api.byatlas.io',
      ARTIFACTS_HOST_SECRET: 'super-secret',
    }

    await handleRequest({ request: requestOf(), env, stubs: stubsOf() })
    const serialized = JSON.stringify(loader.code()?.env)

    expect(serialized).not.toContain('super-secret')
    expect(serialized).not.toContain('ARTIFACTS_HOST_SECRET')
    expect(serialized).not.toContain('api.byatlas.io')
  })
})
