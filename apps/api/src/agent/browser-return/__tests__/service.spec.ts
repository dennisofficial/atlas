import { describe, expect, it } from 'bun:test'
import { EReturnResult } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'

import { cipher } from '../../config/__tests__/config-reader.fixture'
import { BrowserReturnStore } from '../store'
import {
  CALLBACK_PATH,
  CONNECTED,
  PROVIDER_URL,
  WEB_PATH,
  returnFixtureOf,
  sealedCookieOf,
} from './service.fixture'

const testDb = useTestDatabase()
const { serviceOf, beginOf, rowOf } = returnFixtureOf(testDb)

const OTHER_KEY = 'b1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'

const FAILED = { result: EReturnResult.Failed, reason: 'the provider said no' }

describe('BrowserReturnService.begin', () => {
  it('seals the provider url and links the start on the public origin', async () => {
    const begun = await beginOf(serviceOf())

    expect(begun.startUrl).toBe('https://api.byatlas.io/return/start/state-1')
    expect(begun.expiresAt.toISOString()).toBe('2026-11-27T12:10:00.000Z')
    const row = await rowOf()
    if (row === null) throw new Error('the return row was not stored')
    expect(row.flow).toBe('mcp')
    expect(row.callbackPath).toBe(CALLBACK_PATH)
    expect(row.webPath).toBe(WEB_PATH)
    expect(row.surface).toBe('web')
    expect(row.providerUrlSealed).not.toContain('mcp.example.com')
    expect(cipher.decrypt(row.providerUrlSealed)).toContain(PROVIDER_URL)
  })

  it('drops the rows that already expired', async () => {
    const store = new BrowserReturnStore(testDb().db)
    await store.insert({
      state: 'state-old',
      flow: 'mcp',
      userId: null,
      surface: 'web',
      port: null,
      providerUrlSealed: cipher.encrypt(JSON.stringify({ providerUrl: PROVIDER_URL })),
      callbackPath: CALLBACK_PATH,
      webPath: WEB_PATH,
      expiresAt: new Date('2026-11-27T11:00:00.000Z'),
    })

    await beginOf(serviceOf())

    expect(await rowOf('state-old')).toBeNull()
  })
})

describe('BrowserReturnService.answer', () => {
  it('follows a sealed cookie for the same state straight into the ios app', async () => {
    await beginOf(serviceOf())

    const answer = await serviceOf().answer({
      state: 'state-1',
      cookieHeader: sealedCookieOf({
        cipher,
        body: { state: 'state-1', surface: 'ios' },
      }),
      outcome: CONNECTED,
      fallbackWebPath: '/fallback',
    })

    expect(answer.location).toBe(
      'atlas:///settings/integrations?atlasReturn=connected&atlasState=state-1',
    )
  })

  it('falls back to the recorded target without a cookie', async () => {
    const service = serviceOf()
    await beginOf(service)
    await service.start({ state: 'state-1', surface: 'desktop', port: '53682' })

    const answer = await service.answer({
      state: 'state-1',
      cookieHeader: undefined,
      outcome: CONNECTED,
      fallbackWebPath: '/fallback',
    })

    expect(answer.location).toBe(
      'http://127.0.0.1:53682/atlas-return?atlasReturn=connected&atlasState=state-1',
    )
  })

  it('sends a mac recorded without a port to the web page', async () => {
    const service = serviceOf()
    await beginOf(service)
    await service.start({ state: 'state-1', surface: 'desktop' })

    const answer = await service.answer({
      state: 'state-1',
      cookieHeader: undefined,
      outcome: CONNECTED,
      fallbackWebPath: '/fallback',
    })

    expect(answer.location).toBe(
      'https://byatlas.io/settings/integrations?atlasReturn=connected&atlasState=state-1',
    )
  })

  it('ignores a cookie another secret sealed', async () => {
    await beginOf(serviceOf())

    const answer = await serviceOf().answer({
      state: 'state-1',
      cookieHeader: sealedCookieOf({
        cipher: new SecretCipher(OTHER_KEY),
        body: { state: 'state-1', surface: 'ios' },
      }),
      outcome: CONNECTED,
      fallbackWebPath: '/fallback',
    })

    expect(answer.location).toBe(
      'https://byatlas.io/settings/integrations?atlasReturn=connected&atlasState=state-1',
    )
  })

  it('redirects the terminal to its loopback listener', async () => {
    const service = serviceOf()
    await beginOf(service)
    await service.start({ state: 'state-1', surface: 'tui', port: '53682' })

    const answer = await service.answer({
      state: 'state-1',
      cookieHeader: undefined,
      outcome: CONNECTED,
      fallbackWebPath: '/fallback',
    })

    expect(answer.location).toBe(
      'http://127.0.0.1:53682/atlas-return?atlasReturn=connected&atlasState=state-1',
    )
  })

  it('carries a refusal back to the web page with its reason', async () => {
    await beginOf(serviceOf())

    const answer = await serviceOf().answer({
      state: 'state-1',
      cookieHeader: undefined,
      outcome: FAILED,
      fallbackWebPath: '/fallback',
    })

    expect(answer.location).toContain('atlasReturn=failed')
    expect(answer.location).toContain('atlasReason=the+provider+said+no')
  })

  it('answers an unknown state on the web fallback path', async () => {
    const answer = await serviceOf().answer({
      state: 'state-nope',
      cookieHeader: undefined,
      outcome: CONNECTED,
      fallbackWebPath: '/sessions/ses_1',
    })

    expect(answer.location).toBe(
      'https://byatlas.io/sessions/ses_1?atlasReturn=connected&atlasState=state-nope',
    )
  })

  it('clears the cookie on its own path and takes the row once', async () => {
    await beginOf(serviceOf())

    const first = await serviceOf().answer({
      state: 'state-1',
      cookieHeader: undefined,
      outcome: CONNECTED,
      fallbackWebPath: '/fallback',
    })
    const second = await serviceOf().answer({
      state: 'state-1',
      cookieHeader: undefined,
      outcome: CONNECTED,
      fallbackWebPath: '/fallback',
    })

    expect(first.clearCookie).toBe(
      `atlas_return=; Max-Age=0; Path=${CALLBACK_PATH}; HttpOnly; Secure; SameSite=Lax`,
    )
    expect(first.location).toContain('/settings/integrations?')
    expect(second.location).toContain('/fallback?')
    expect(await rowOf()).toBeNull()
  })
})
