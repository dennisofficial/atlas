import { EReturnSurface } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { afterEach, describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { seedGroup, seedOwner } from '../../config/__tests__/config-reader.fixture'
import { MCP_OAUTH_CALLBACK_PATH } from '../callback'
import { returnPathOf } from '../redirect'
import type { McpReturnTarget } from '../types'
import { answerOf, cookieOf, returnsOver, seedPending, tokenFetch } from './callback.fixture'
import { WEB_ORIGIN, restoreFetch, seedCloudServer } from './fixtures'

const testDb = useTestDatabase()

afterEach(restoreFetch)

const AUTHORIZE_URL = 'https://auth.example.com/authorize?state=state-1'

const seeded = async (args: { db?: Db; id?: string; target?: McpReturnTarget } = {}) => {
  const db = args.db ?? testDb().db
  await seedOwner(db)
  await seedCloudServer({ db, name: 'posthog' })
  await seedPending({
    db,
    id: args.id ?? 'state-1',
    mcpServerId: 'srv-posthog',
    ...(args.target === undefined ? {} : { target: args.target }),
  })
  return db
}

const startReturnOf = async (args: { db: Db; surface: EReturnSurface; port?: number }) => {
  const returns = returnsOver(args.db)
  await returns.begin({
    flow: 'mcp',
    state: 'state-1',
    providerUrl: AUTHORIZE_URL,
    callbackPath: MCP_OAUTH_CALLBACK_PATH,
    webPath: returnPathOf({ kind: 'session', id: 'ses_1' }),
  })
  return await returns.start({ state: 'state-1', surface: args.surface, port: args.port })
}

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

const RETURN_QUERY = 'atlasReturn=connected&atlasState=state-1'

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

function webOf(path: string): string {
  return `${WEB_ORIGIN}${path}?${RETURN_QUERY}`
}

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

describe('the mcp sign-in return', () => {
  it('returns to the web session the flow started from', async () => {
    const db = await seeded()
    tokenFetch()

    const answer = await answerOf({ db, query: 'state=state-1&code=code-1' })

    expect(answer.location).toBe(webOf('/sessions/ses_1'))
  })

  it('clears the return cookie on the callback path so the browser forgets the surface', async () => {
    const db = await seeded()
    await startReturnOf({ db, surface: EReturnSurface.Web })
    tokenFetch()

    const answer = await answerOf({ db, query: 'state=state-1&code=code-1' })

    expect(answer.setCookie).toContain('atlas_return=; Max-Age=0')
    expect(answer.setCookie).toContain(`Path=${MCP_OAUTH_CALLBACK_PATH}`)
  })

  it('answers the user settings page that started the flow', async () => {
    const db = await seeded({
      target: { surface: 'web', screen: { kind: 'settings', scope: 'user' } },
    })
    tokenFetch()

    const answer = await answerOf({ db, query: 'state=state-1&code=code-1' })

    const location = new URL(answer.location)
    expect(location.pathname).toBe('/settings/integrations')
    expect(location.searchParams.get('atlasReturn')).toBe('connected')
    expect(location.searchParams.get('atlasState')).toBe('state-1')
  })

  it('answers the project settings page with the framework params', async () => {
    const db = await seeded({
      target: { surface: 'web', screen: { kind: 'settings', scope: 'project', id: 'proj_9' } },
    })
    tokenFetch()

    const answer = await answerOf({ db, query: 'state=state-1&code=code-1' })

    const location = new URL(answer.location)
    expect(location.pathname).toBe('/projects/proj_9/settings/mcp')
    expect(location.searchParams.get('atlasReturn')).toBe('connected')
    expect(location.searchParams.has('mcpOauth')).toBe(false)
  })

  it('answers a group settings flow on its page', async () => {
    const db = await seeded({
      target: { surface: 'web', screen: { kind: 'settings', scope: 'group', id: 'grp-1' } },
    })
    await seedGroup(db)
    await db.orm.public.McpServer.where({ id: 'srv-posthog' }).updateAndCount({
      userId: null,
      groupId: 'grp-1',
    })
    tokenFetch()

    const answer = await answerOf({ db, query: 'state=state-1&code=code-1' })

    const location = new URL(answer.location)
    expect(location.pathname).toBe('/groups/grp-1/settings/mcp')
    expect(location.searchParams.get('atlasReturn')).toBe('connected')
  })

  it('reports a failed settings sign-in on its own page', async () => {
    const db = await seeded({
      target: { surface: 'web', screen: { kind: 'settings', scope: 'project', id: 'proj_9' } },
    })
    await db.orm.public.McpOauthPending.where({ id: 'state-1' }).updateAndCount({
      expiresAt: new Date(Date.now() - 1_000),
    })

    const answer = await answerOf({ db, query: 'state=state-1&code=c' })

    const location = new URL(answer.location)
    expect(location.pathname).toBe('/projects/proj_9/settings/mcp')
    expect(location.searchParams.get('atlasReturn')).toBe('failed')
    expect(location.searchParams.get('atlasReason')).toBe('expired')
  })

  it('reports an unknown state on the integrations page', async () => {
    const { db } = testDb()
    await seedOwner(db)

    const answer = await answerOf({ db, query: 'state=nowhere&code=c' })

    const location = new URL(answer.location)
    expect(location.pathname).toBe('/settings/integrations')
    expect(location.searchParams.get('atlasReturn')).toBe('failed')
    expect(location.searchParams.get('atlasReason')).toBe('unknown_state')
  })
})
