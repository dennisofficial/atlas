import type { Db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { afterEach, describe, expect, it } from 'bun:test'

import { seedOwner } from '../../config/__tests__/config-reader.fixture'
import { BrowserReturnService } from '../../browser-return/service'
import { mcpOauthGatewayOf } from '../gateway'
import { sealedPendingSchema } from '../types'
import { unsealJson } from '../seal'
import { exchangeAuthorizationCode } from '../token'
import {
  REDIRECT_URI,
  REGISTRATION_ENDPOINT,
  SERVER_URL,
  TOKEN_ENDPOINT,
  cipher,
  discoveryFetch,
  json,
  restoreFetch,
  seedCloudServer,
  stubFetch,
} from './fixtures'

const testDb = useTestDatabase()

afterEach(restoreFetch)

const METADATA_URL = 'https://api.byatlas.io/oauth/client-metadata.json'

const gatewayOver = (args: { db: Db; publicUrl: string }) =>
  mcpOauthGatewayOf({
    db: args.db,
    cipher,
    publicUrl: args.publicUrl,
    allowLocalTargets: true,
    returns: new BrowserReturnService({
      db: args.db,
      cipher,
      publicUrl: args.publicUrl,
      webOrigin: 'https://app.byatlas.io',
    }),
  })

const beginArgs = {
  userId: 'user-1',
  projectId: 'proj-1',
  name: 'vercel',
  url: SERVER_URL,
  returnTarget: { surface: 'web' as const, screen: { kind: 'session' as const, id: 'ses_1' } },
}

const seeded = async (): Promise<Db> => {
  const { db } = testDb()
  await seedOwner(db)
  await seedCloudServer({ db, name: 'vercel' })
  return db
}

describe('begin with a client metadata document', () => {
  it('names the metadata document as the client and registers nothing', async () => {
    const db = await seeded()
    const { calls } = stubFetch(discoveryFetch({ metadataDocument: true }))

    const result = await gatewayOver({ db, publicUrl: 'https://api.byatlas.io' }).begin(beginArgs)

    if (!result.ok) throw new Error(result.reason)
    const url = new URL(result.url)
    expect(url.searchParams.get('client_id')).toBe(METADATA_URL)
    expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT_URI)
    expect(calls.some((call) => call.url === REGISTRATION_ENDPOINT)).toBe(false)
    const [pending] = await db.orm.public.McpOauthPending.all()
    const sealed = unsealJson({
      cipher,
      sealed: pending?.sealed ?? '',
      schema: sealedPendingSchema,
    })
    expect(sealed.clientInfo).toEqual({ clientId: METADATA_URL })
  })

  it('signs in without registration when the server offers only the document', async () => {
    const db = await seeded()
    stubFetch(discoveryFetch({ metadataDocument: true, registration: null }))

    const result = await gatewayOver({ db, publicUrl: 'https://api.byatlas.io' }).begin(beginArgs)

    expect(result.ok).toBe(true)
  })

  it('registers dynamically from a local api, which no server can fetch a document from', async () => {
    const db = await seeded()
    const { calls } = stubFetch(discoveryFetch({ metadataDocument: true }))

    const result = await gatewayOver({ db, publicUrl: 'http://localhost:3000' }).begin(beginArgs)

    if (!result.ok) throw new Error(result.reason)
    expect(new URL(result.url).searchParams.get('client_id')).toBe('client-1')
    expect(calls.some((call) => call.url === REGISTRATION_ENDPOINT)).toBe(true)
  })
})

describe('the code exchange of a metadata document client', () => {
  it('sends the document url as client_id with no client authentication', async () => {
    const requests: Array<{ headers: Headers; body: URLSearchParams }> = []

    await exchangeAuthorizationCode({
      tokenEndpoint: TOKEN_ENDPOINT,
      code: 'code-1',
      codeVerifier: 'verifier-1',
      redirectUri: REDIRECT_URI,
      client: { clientId: METADATA_URL },
      authMethods: ['client_secret_basic', 'client_secret_post', 'none'],
      nowMs: 0,
      fetch: async (_input, init) => {
        requests.push({
          headers: new Headers(init?.headers),
          body: new URLSearchParams(typeof init?.body === 'string' ? init.body : ''),
        })
        return json({ access_token: 'at-1' })
      },
    })

    expect(requests[0]?.headers.get('authorization')).toBeNull()
    expect(requests[0]?.body.get('client_id')).toBe(METADATA_URL)
    expect(requests[0]?.body.get('client_secret')).toBeNull()
  })
})
