import { EReturnSurface } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { afterEach, describe, expect, it } from 'bun:test'

import { seedGroup, seedOwner } from '../../config/__tests__/config-reader.fixture'
import { MCP_OAUTH_CALLBACK_PATH } from '../callback'
import { answerOf, tokenFetch } from './callback.fixture'
import { restoreFetch } from './fixtures'
import { seededOf, startReturnOf, webOf } from './sign-in-surface.fixture'

const testDb = useTestDatabase()
const seeded = seededOf(testDb)

afterEach(restoreFetch)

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
