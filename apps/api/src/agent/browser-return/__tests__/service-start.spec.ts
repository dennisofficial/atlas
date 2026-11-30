import { describe, expect, it } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import {
  CALLBACK_PATH,
  PROVIDER_URL,
  WEB_PATH,
  cookieBodyOf,
  NOW,
  returnFixtureOf,
} from './service.fixture'

const testDb = useTestDatabase()
const { serviceOf, beginOf, rowOf } = returnFixtureOf(testDb)

describe('BrowserReturnService.start', () => {
  it('sends the browser to the provider with a sealed cookie scoped to the callback', async () => {
    const service = serviceOf()
    await beginOf(service)

    const answer = await service.start({ state: 'state-1', surface: 'ios', port: '53682' })

    if (answer.kind !== 'redirect') throw new Error('an open link must redirect')
    expect(answer.location).toBe(PROVIDER_URL)
    expect(answer.cookie).toContain(`Path=${CALLBACK_PATH}`)
    expect(answer.cookie).toContain('HttpOnly')
    expect(answer.cookie).toContain('Secure')
    expect(answer.cookie).toContain('SameSite=Lax')
    expect(answer.cookie).toContain('Max-Age=600')
    expect(cookieBodyOf(answer.cookie)).toEqual({ state: 'state-1', surface: 'ios' })
    const row = await rowOf()
    expect(row?.surface).toBe('ios')
    expect(row?.port).toBeNull()
  })

  it('records the surface and the loopback port of a terminal', async () => {
    const service = serviceOf()
    await beginOf(service)

    const answer = await service.start({ state: 'state-1', surface: 'tui', port: '53682' })

    if (answer.kind !== 'redirect') throw new Error('an open link must redirect')
    expect(cookieBodyOf(answer.cookie)).toEqual({
      state: 'state-1',
      surface: 'tui',
      port: 53682,
    })
    const row = await rowOf()
    expect(row?.surface).toBe('tui')
    expect(row?.port).toBe(53682)
  })

  const EXPIRED_REASON = 'That sign-in link expired. Tap Sign in again.'
  const EXPIRED_REASON_QUERY = 'That+sign-in+link+expired.+Tap+Sign+in+again.'

  const EXPIRED_LINKS: { surface: string; port?: string; location: string }[] = [
    {
      surface: 'ios',
      location: `atlas:///?atlasReturn=failed&atlasState=state-1&atlasReason=${EXPIRED_REASON_QUERY}`,
    },
    {
      surface: 'web',
      location: `https://byatlas.io/?atlasReturn=failed&atlasState=state-1&atlasReason=${EXPIRED_REASON_QUERY}`,
    },
    {
      surface: 'desktop',
      port: '53682',
      location: `http://127.0.0.1:53682/atlas-return?atlasReturn=failed&atlasState=state-1&atlasReason=${EXPIRED_REASON_QUERY}`,
    },
    {
      surface: 'tui',
      port: '53682',
      location: `http://127.0.0.1:53682/atlas-return?atlasReturn=failed&atlasState=state-1&atlasReason=${EXPIRED_REASON_QUERY}`,
    },
    {
      surface: 'nonsense',
      location: `https://byatlas.io/?atlasReturn=failed&atlasState=state-1&atlasReason=${EXPIRED_REASON_QUERY}`,
    },
  ]

  for (const link of EXPIRED_LINKS)
    it(`sends an unknown link on ${link.surface} back as a failed return`, async () => {
      const answer = await serviceOf().start({
        state: 'state-1',
        surface: link.surface,
        port: link.port,
      })

      expect(answer).toEqual({ kind: 'expired', location: link.location })
    })

  it('sends an expired link back to the page it started from', async () => {
    await beginOf(serviceOf(), { ttlMs: 1000 })

    const answer = await serviceOf({ now: () => new Date(NOW.getTime() + 60_000) }).start({
      state: 'state-1',
      surface: 'ios',
    })

    if (answer.kind !== 'expired') throw new Error('an expired link must send the user back')
    const location = new URL(answer.location)
    expect(location.protocol).toBe('atlas:')
    expect(location.pathname).toBe(WEB_PATH)
    expect(location.searchParams.get('atlasReturn')).toBe('failed')
    expect(location.searchParams.get('atlasState')).toBe('state-1')
    expect(location.searchParams.get('atlasReason')).toBe(EXPIRED_REASON)
  })

  it('sends a link whose provider url cannot be read back as a failed return', async () => {
    await beginOf(serviceOf())
    await testDb().db.orm.public.BrowserReturnPending.where({ state: 'state-1' }).updateAndCount({
      providerUrlSealed: 'not-sealed',
    })

    const answer = await serviceOf().start({ state: 'state-1', surface: 'web' })

    if (answer.kind !== 'expired') throw new Error('an unreadable link must send the user back')
    expect(answer.location).toBe(
      `https://byatlas.io${WEB_PATH}?atlasReturn=failed&atlasState=state-1&atlasReason=${EXPIRED_REASON_QUERY}`,
    )
  })

  it('keeps every html page out of the api sources', async () => {
    const root = join(import.meta.dir, '../../..')
    const offending: string[] = []
    for await (const file of new Bun.Glob('**/*.ts').scan({ cwd: root })) {
      if (file.endsWith('.spec.ts') || file.includes('/__tests__/')) continue
      const source = readFileSync(join(root, file), 'utf8')
      if (source.includes('expired or was already used')) offending.push(file)
    }
    expect(offending).toEqual([])
    expect(existsSync(join(root, 'agent/browser-return/pages.ts'))).toBe(false)
  })
})
