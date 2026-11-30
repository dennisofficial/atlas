import { describe, expect, it } from 'bun:test'
import { EReturnResult } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'

import { cipher } from '../../config/__tests__/config-reader.fixture'
import { BrowserReturnService, type BrowserReturnServiceArgs } from '../service'

const testDb = useTestDatabase()

const NOW = new Date('2026-11-27T12:00:00.000Z')
const PROVIDER_URL = 'https://mcp.example.com/authorize?state=pkce-1'
const CALLBACK_PATH = '/mcp-oauth/callback'
const WEB_PATH = '/settings/integrations'
const _OTHER_KEY = 'b1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'

const CONNECTED = { result: EReturnResult.Connected }
const _FAILED = { result: EReturnResult.Failed, reason: 'the provider said no' }

const serviceOf = (over: Partial<BrowserReturnServiceArgs> = {}): BrowserReturnService =>
  new BrowserReturnService({
    db: testDb().db,
    cipher,
    publicUrl: 'https://api.byatlas.io/v1',
    webOrigin: 'https://byatlas.io',
    now: () => NOW,
    ...over,
  })

const beginOf = (
  service: BrowserReturnService,
  args: { state?: string; ttlMs?: number } = {},
): Promise<{ startUrl: string; expiresAt: Date }> =>
  service.begin({
    flow: 'mcp',
    state: args.state ?? 'state-1',
    providerUrl: PROVIDER_URL,
    callbackPath: CALLBACK_PATH,
    webPath: WEB_PATH,
    ttlMs: args.ttlMs,
  })

const _rowOf = (state = 'state-1') => testDb().db.orm.public.BrowserReturnPending.first({ state })

const _sealedCookieOf = (args: { cipher: SecretCipher; body: unknown }): string =>
  `atlas_return=${encodeURIComponent(args.cipher.encrypt(JSON.stringify(args.body)))}`

const _cookieBodyOf = (setCookie: string): unknown => {
  const raw = setCookie.slice(setCookie.indexOf('=') + 1, setCookie.indexOf(';'))
  return JSON.parse(cipher.decrypt(decodeURIComponent(raw)))
}

describe('BrowserReturnService.answer under load', () => {
  it('hands the row to one of two callbacks that race', async () => {
    await beginOf(serviceOf())
    const answerOnce = () =>
      serviceOf().answer({
        state: 'state-1',
        cookieHeader: undefined,
        outcome: CONNECTED,
        fallbackWebPath: '/fallback',
      })

    const answers = await Promise.all([answerOnce(), answerOnce(), answerOnce()])

    const located = answers.map((answer) => answer.location)
    expect(located.filter((location) => location.includes('/settings/integrations?'))).toHaveLength(
      1,
    )
  })

  it('answers an expired row on the fallback path', async () => {
    const service = serviceOf()
    await beginOf(service)
    await service.start({ state: 'state-1', surface: 'desktop' })

    const answer = await serviceOf({ now: () => new Date(NOW.getTime() + 60 * 60_000) }).answer({
      state: 'state-1',
      cookieHeader: undefined,
      outcome: CONNECTED,
      fallbackWebPath: '/fallback',
    })

    expect(answer.location).toContain('https://byatlas.io/fallback?')
  })
})
