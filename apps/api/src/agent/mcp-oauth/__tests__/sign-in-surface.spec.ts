import { EReturnSurface } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { afterEach, describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { seedGroup } from '../../config/__tests__/config-reader.fixture'
import type { McpReturnTarget } from '../types'
import { answerOf, cookieOf, tokenFetch } from './callback.fixture'
import { WEB_ORIGIN, restoreFetch } from './fixtures'
import { RETURN_QUERY, seededOf, startReturnOf, webOf } from './sign-in-surface.fixture'

const testDb = useTestDatabase()

afterEach(restoreFetch)

const seeded = seededOf(testDb)

type Screen = McpReturnTarget['screen']

const SCREENS: { name: string; screen: Screen; path: string }[] = [
  { name: 'session', screen: { kind: 'session', id: 'ses_1' }, path: '/sessions/ses_1' },
  {
    name: 'user settings',
    screen: { kind: 'settings', scope: 'user' },
    path: '/settings/integrations',
  },
  {
    name: 'group settings',
    screen: { kind: 'settings', scope: 'group', id: 'grp-1' },
    path: '/groups/grp-1/settings/mcp',
  },
  {
    name: 'project settings',
    screen: { kind: 'settings', scope: 'project', id: 'proj_9' },
    path: '/projects/proj_9/settings/mcp',
  },
]

const SURFACES: {
  name: string
  cookie: { surface: EReturnSurface; port?: number } | undefined
  returnsTo: (path: string) => string
}[] = [
  { name: 'web', cookie: { surface: EReturnSurface.Web }, returnsTo: webOf },
  {
    name: 'ios',
    cookie: { surface: EReturnSurface.Ios },
    returnsTo: (path) => `atlas://${path}?${RETURN_QUERY}`,
  },
  {
    name: 'desktop with a port',
    cookie: { surface: EReturnSurface.Desktop, port: 43117 },
    returnsTo: () => `http://127.0.0.1:43117/atlas-return?${RETURN_QUERY}`,
  },
  {
    name: 'tui with a port',
    cookie: { surface: EReturnSurface.Tui, port: 43117 },
    returnsTo: () => `http://127.0.0.1:43117/atlas-return?${RETURN_QUERY}`,
  },
  { name: 'desktop without a port', cookie: { surface: EReturnSurface.Desktop }, returnsTo: webOf },
  { name: 'unknown', cookie: undefined, returnsTo: webOf },
]

const seedScreen = async (screen: Screen) => {
  const db = await seeded({ target: { surface: 'web', screen } })
  if (screen.kind === 'settings' && screen.scope === 'group') {
    await seedGroup(db)
    await db.orm.public.McpServer.where({ id: 'srv-posthog' }).updateAndCount({
      userId: null,
      groupId: 'grp-1',
    })
  }
  return db
}

describe('the mcp sign-in return goes straight back to the surface that started it', () => {
  for (const surface of SURFACES)
    for (const screen of SCREENS)
      it(`answers ${surface.name} on the ${screen.name} screen with a redirect`, async () => {
        const db = await seedScreen(screen.screen)
        tokenFetch()

        const answer = await answerOf({
          db,
          query: 'state=state-1&code=code-1',
          ...(surface.cookie === undefined
            ? {}
            : { cookie: cookieOf({ state: 'state-1', ...surface.cookie }) }),
        })

        expect(answer.location).toBe(surface.returnsTo(screen.path))
      })

  for (const surface of SURFACES) {
    const cookie = (state: string) =>
      surface.cookie === undefined ? {} : { cookie: cookieOf({ state, ...surface.cookie }) }

    it(`answers a provider error on ${surface.name} with a failed redirect`, async () => {
      const db = await seeded()

      const answer = await answerOf({
        db,
        query: 'state=state-1&error=access_denied',
        ...cookie('state-1'),
      })

      const location = new URL(answer.location)
      expect(
        answer.location.startsWith(surface.returnsTo('/sessions/ses_1').split('?')[0] ?? ''),
      ).toBe(true)
      expect(location.searchParams.get('atlasReturn')).toBe('failed')
      expect(location.searchParams.get('atlasState')).toBe('state-1')
      expect(location.searchParams.get('atlasReason')).not.toBeNull()
    })

    it(`answers an unknown state on ${surface.name} with a failed redirect`, async () => {
      const db = testDb().db
      tokenFetch()

      const answer = await answerOf({
        db,
        query: 'state=state-nope&code=code-1',
        ...cookie('state-nope'),
      })

      const location = new URL(answer.location)
      expect(location.searchParams.get('atlasReturn')).toBe('failed')
      expect(location.searchParams.get('atlasState')).toBe('state-nope')
    })
  }

  it('answers a failed sign-in on ios with the app scheme and the reason', async () => {
    const db = await seeded()

    const answer = await answerOf({
      db,
      query: 'state=state-1&error=access_denied',
      cookie: cookieOf({ state: 'state-1', surface: EReturnSurface.Ios }),
    })

    const location = new URL(answer.location)
    expect(location.protocol).toBe('atlas:')
    expect(location.pathname).toBe('/sessions/ses_1')
    expect(location.searchParams.get('atlasReturn')).toBe('failed')
    expect(location.searchParams.get('atlasReason')).not.toBeNull()
  })

  it('keeps every chooser phrase out of the api sources', async () => {
    const root = join(import.meta.dir, '../../..')
    const offending: string[] = []
    for await (const file of new Bun.Glob('**/*.ts').scan({ cwd: root })) {
      if (file.endsWith('.spec.ts')) continue
      const source = readFileSync(join(root, file), 'utf8')
      for (const phrase of ['Open Atlas', 'Continue in the browser', 'Continue in Atlas'])
        if (source.includes(phrase)) offending.push(`${file}: ${phrase}`)
    }
    expect(offending).toEqual([])
  })

  it('falls back to the surface the start link recorded when the browser lost the cookie', async () => {
    const db = await seeded()
    await startReturnOf({ db, surface: EReturnSurface.Ios })
    tokenFetch()

    const answer = await answerOf({ db, query: 'state=state-1&code=code-1' })

    expect(answer.location).toBe(`atlas:///sessions/ses_1?${RETURN_QUERY}`)
  })

  it('ignores a return cookie sealed for another sign-in', async () => {
    const db = await seeded()
    tokenFetch()

    const answer = await answerOf({
      db,
      query: 'state=state-1&code=code-1',
      cookie: cookieOf({ state: 'state-other', surface: EReturnSurface.Ios }),
    })

    expect(new URL(answer.location).origin).toBe(WEB_ORIGIN)
  })
})
