import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'bun:test'

import { EnvService } from '../../../_core/config/env/env.service'
import {
  BUILDS_URL,
  compareVersions,
  type FetchLike,
  newestTesterBuildOf,
} from './app-store-connect-client'
import { TESTFLIGHT_CACHE_MS, TestflightService } from './testflight.service'

const DETAIL_ID = 'bcb3b13e-detail'

const buildOf = (args: { version: string; detailId: string }) => ({
  type: 'builds',
  id: `build-${args.version}`,
  attributes: {
    version: args.version,
    uploadedDate: '2026-11-30T21:03:39-08:00',
    expired: false,
    processingState: 'VALID',
  },
  relationships: { buildBetaDetail: { data: { type: 'buildBetaDetails', id: args.detailId } } },
})

const detailOf = (args: { id: string; external: string }) => ({
  type: 'buildBetaDetails',
  id: args.id,
  attributes: { internalBuildState: 'IN_BETA_TESTING', externalBuildState: args.external },
})

const SAMPLE = {
  data: [buildOf({ version: '44', detailId: DETAIL_ID })],
  included: [
    detailOf({ id: DETAIL_ID, external: 'IN_BETA_TESTING' }),
    { type: 'preReleaseVersions', id: 'pre-1', attributes: { version: '1.0.0' } },
  ],
}

const PRIVATE_KEY = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString()
  .replace(/\n/g, '\\n')

const ENV = { ASC_KEY_ID: 'KEY123', ASC_ISSUER_ID: 'issuer-1', ASC_PRIVATE_KEY: PRIVATE_KEY }

const fakeFetch = (answer: () => Promise<Response>) => {
  const calls: { url: string; authorization: string | undefined }[] = []
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, authorization: init.headers.Authorization })
    return answer()
  }
  return { calls, fetch }
}

const clock = () => {
  const state = { now: 1_800_000_000_000 }
  return { state, now: () => state.now }
}

const serviceOf = (args: { env: Record<string, string>; fetch: FetchLike; now: () => number }) =>
  new TestflightService(new EnvService(args.env), args.fetch, args.now)

describe('newestTesterBuildOf', () => {
  it('reads the build number from a real response', () => {
    expect(newestTesterBuildOf(SAMPLE)).toBe('44')
  })

  it('skips builds external testers cannot install and picks the highest version', () => {
    const body = {
      data: [
        buildOf({ version: '9', detailId: 'd9' }),
        buildOf({ version: '10', detailId: 'd10' }),
        buildOf({ version: '11', detailId: 'd11' }),
      ],
      included: [
        detailOf({ id: 'd9', external: 'IN_BETA_TESTING' }),
        detailOf({ id: 'd10', external: 'IN_BETA_TESTING' }),
        detailOf({ id: 'd11', external: 'WAITING_FOR_BETA_REVIEW' }),
      ],
    }
    expect(newestTesterBuildOf(body)).toBe('10')
  })

  it('answers null when no build is in beta testing', () => {
    expect(newestTesterBuildOf({ data: [], included: [] })).toBeNull()
  })

  it('compares dotted versions segment by segment', () => {
    expect(compareVersions({ left: '1.10.0', right: '1.9.3' })).toBeGreaterThan(0)
    expect(compareVersions({ left: '1.2', right: '1.2.0' })).toBe(0)
    expect(compareVersions({ left: '2', right: '10' })).toBeLessThan(0)
  })
})

describe('TestflightService', () => {
  it('answers null without App Store Connect credentials and never fetches', async () => {
    const { calls, fetch } = fakeFetch(async () => Response.json(SAMPLE))
    const service = serviceOf({ env: {}, fetch, now: clock().now })
    expect(await service.latestBuild()).toEqual({ buildNumber: null })
    expect(calls).toHaveLength(0)
  })

  it('fetches with a signed ES256 token and caches the answer for five minutes', async () => {
    const time = clock()
    const { calls, fetch } = fakeFetch(async () => Response.json(SAMPLE))
    const service = serviceOf({ env: ENV, fetch, now: time.now })
    expect(await service.latestBuild()).toEqual({ buildNumber: '44' })
    expect(await service.latestBuild()).toEqual({ buildNumber: '44' })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(BUILDS_URL)
    const token = (calls[0]?.authorization ?? '').replace(/^Bearer /, '')
    const [header, payload, signature] = token.split('.')
    expect(JSON.parse(Buffer.from(header ?? '', 'base64url').toString())).toEqual({
      alg: 'ES256',
      kid: 'KEY123',
      typ: 'JWT',
    })
    const nowS = Math.floor(time.state.now / 1000)
    expect(JSON.parse(Buffer.from(payload ?? '', 'base64url').toString())).toEqual({
      iss: 'issuer-1',
      iat: nowS,
      exp: nowS + 900,
      aud: 'appstoreconnect-v1',
    })
    expect(Buffer.from(signature ?? '', 'base64url')).toHaveLength(64)
    time.state.now += TESTFLIGHT_CACHE_MS
    await service.latestBuild()
    expect(calls).toHaveLength(2)
    expect(calls[1]?.authorization).toBe(calls[0]?.authorization)
  })

  it('shares one request between concurrent callers', async () => {
    const { calls, fetch } = fakeFetch(async () => Response.json(SAMPLE))
    const service = serviceOf({ env: ENV, fetch, now: clock().now })
    const replies = await Promise.all([service.latestBuild(), service.latestBuild()])
    expect(replies).toEqual([{ buildNumber: '44' }, { buildNumber: '44' }])
    expect(calls).toHaveLength(1)
  })

  it('keeps the last good answer when App Store Connect fails', async () => {
    const time = clock()
    const upstream = { failing: false }
    const { fetch } = fakeFetch(async () =>
      upstream.failing ? new Response('nope', { status: 500 }) : Response.json(SAMPLE),
    )
    const service = serviceOf({ env: ENV, fetch, now: time.now })
    expect(await service.latestBuild()).toEqual({ buildNumber: '44' })
    upstream.failing = true
    time.state.now += TESTFLIGHT_CACHE_MS
    expect(await service.latestBuild()).toEqual({ buildNumber: '44' })
  })

  it('answers null when the first lookup fails', async () => {
    const { fetch } = fakeFetch(async () => {
      throw new Error('offline')
    })
    const service = serviceOf({ env: ENV, fetch, now: clock().now })
    expect(await service.latestBuild()).toEqual({ buildNumber: null })
  })
})
