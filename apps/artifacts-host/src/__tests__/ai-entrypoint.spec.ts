import { afterEach, describe, expect, mock, test } from 'bun:test'
import { EAuthKind, EAuthProvider } from '@dltech/atlas-core'

mock.module('cloudflare:workers', () => ({
  WorkerEntrypoint: class {
    constructor(
      readonly ctx: unknown,
      readonly env: unknown,
    ) {}
  },
}))

const { ArtifactAI } = await import('../entrypoints')

const realFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = realFetch
})

const ctxOf = (subdomain: string) => ({ props: { subdomain } })

const envOf = () => ({ ATLAS_API_ORIGIN: 'https://api.test', ARTIFACTS_HOST_SECRET: 'host-secret' })

describe('ArtifactAI entrypoint', () => {
  test('exposes only the credential, refresh and rotate methods over RPC', () => {
    expect(Object.getOwnPropertyNames(ArtifactAI.prototype).sort()).toEqual([
      'constructor',
      'credential',
      'refresh',
      'rotate',
    ])
  })

  test('always asks for the subdomain the host set in props', async () => {
    const bodies: unknown[] = []
    globalThis.fetch = Object.assign(
      async (_input: string | URL | Request, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return Response.json({
          provider: EAuthProvider.Gateway,
          kind: EAuthKind.ApiKey,
          accountId: 'acc-1',
          apiKey: 'sk-test',
        })
      },
      { preconnect: realFetch.preconnect },
    )
    const entrypoint: InstanceType<typeof ArtifactAI> = Reflect.construct(ArtifactAI, [
      ctxOf('owner-sub'),
      envOf(),
    ])

    await entrypoint.credential('gateway')

    expect(bodies).toEqual([{ action: 'read', subdomain: 'owner-sub', name: 'gateway' }])
  })
})
