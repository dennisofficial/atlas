import { useTestDatabase } from '@dltech/atlas-db/testing'
import { afterEach, describe, expect, it } from 'bun:test'

import { seedOwner } from '../../config/__tests__/config-reader.fixture'
import { mcpOauthCallbackOf } from '../callback'
import { returnsOver, seedPending, tokenFetch, SESSION_ON_WEB } from './callback.fixture'
import { cipher, restoreFetch, seedCloudServer } from './fixtures'

const testDb = useTestDatabase()

afterEach(restoreFetch)

type Granted = { sessionId: string }

const handlerOver = (args: {
  db: ReturnType<typeof testDb>['db']
  onGranted: (granted: Granted) => Promise<void>
}) =>
  mcpOauthCallbackOf({
    db: args.db,
    cipher,
    returns: returnsOver(args.db),
    allowLocalTargets: true,
    onGranted: args.onGranted,
  })

const approve = async (args: { handler: ReturnType<typeof handlerOver>; query: string }) =>
  new URL(
    (await args.handler({ query: new URLSearchParams(args.query) })).location,
  ).searchParams.get('atlasReturn')

describe('the mcp oauth callback announces a stored grant', () => {
  it('names the session that started the sign-in once the grant is stored', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedCloudServer({ db, name: 'posthog' })
    await seedPending({ db, id: 'state-good', mcpServerId: 'srv-posthog' })
    tokenFetch()
    const granted: Granted[] = []
    const handler = handlerOver({
      db,
      onGranted: async (grant) => {
        granted.push(grant)
      },
    })

    const outcome = await approve({ handler, query: 'state=state-good&code=code-1' })

    expect(outcome).toBe('connected')
    expect(granted).toEqual([{ sessionId: 'ses_1' }])
  })

  it('announces nothing when the sign-in did not start in a session', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedCloudServer({ db, name: 'posthog' })
    await seedPending({
      db,
      id: 'state-settings',
      mcpServerId: 'srv-posthog',
      target: { ...SESSION_ON_WEB, screen: { kind: 'settings', scope: 'user' } },
    })
    tokenFetch()
    const granted: Granted[] = []
    const handler = handlerOver({
      db,
      onGranted: async (grant) => {
        granted.push(grant)
      },
    })

    const outcome = await approve({ handler, query: 'state=state-settings&code=code-1' })

    expect(outcome).toBe('connected')
    expect(granted).toEqual([])
  })

  it('announces nothing when the provider refuses', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedCloudServer({ db, name: 'posthog' })
    await seedPending({ db, id: 'state-denied', mcpServerId: 'srv-posthog' })
    const granted: Granted[] = []
    const handler = handlerOver({
      db,
      onGranted: async (grant) => {
        granted.push(grant)
      },
    })

    const outcome = await approve({ handler, query: 'state=state-denied&error=access_denied' })

    expect(outcome).toBe('failed')
    expect(granted).toEqual([])
  })

  it('still reports the sign-in as connected when the announcement fails', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedCloudServer({ db, name: 'posthog' })
    await seedPending({ db, id: 'state-good', mcpServerId: 'srv-posthog' })
    tokenFetch()
    const handler = handlerOver({
      db,
      onGranted: async () => {
        throw new Error('the bus is down')
      },
    })

    expect(await approve({ handler, query: 'state=state-good&code=code-1' })).toBe('connected')
  })
})
