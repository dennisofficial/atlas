import { EReturnResult } from '@dltech/atlas-core'
import type { TestDatabase } from '@dltech/atlas-db/testing'
import { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'

import { cipher } from '../../config/__tests__/config-reader.fixture'
import { BrowserReturnService, type BrowserReturnServiceArgs } from '../service'

export const NOW = new Date('2026-11-27T12:00:00.000Z')
export const PROVIDER_URL = 'https://mcp.example.com/authorize?state=pkce-1'
export const CALLBACK_PATH = '/mcp-oauth/callback'
export const WEB_PATH = '/settings/integrations'

export const CONNECTED = { result: EReturnResult.Connected }

export const sealedCookieOf = (args: { cipher: SecretCipher; body: unknown }): string =>
  `atlas_return=${encodeURIComponent(args.cipher.encrypt(JSON.stringify(args.body)))}`

export const cookieBodyOf = (setCookie: string): unknown => {
  const raw = setCookie.slice(setCookie.indexOf('=') + 1, setCookie.indexOf(';'))
  return JSON.parse(cipher.decrypt(decodeURIComponent(raw)))
}

export const returnFixtureOf = (testDb: () => TestDatabase) => {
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

  const rowOf = (state = 'state-1') => testDb().db.orm.public.BrowserReturnPending.first({ state })

  return { serviceOf, beginOf, rowOf }
}
