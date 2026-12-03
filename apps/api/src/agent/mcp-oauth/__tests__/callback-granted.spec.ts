import { useTestDatabase } from '@dltech/atlas-db/testing'
import { afterEach, describe, expect, it } from 'bun:test'

import { seedOwner } from '../../config/__tests__/config-reader.fixture'
import { mcpOauthCallbackOf } from '../callback'
import type { McpServerGrantRow } from '../types'
import { returnsOver, seedPending, tokenFetch, SESSION_ON_WEB } from './callback.fixture'
import { cipher, restoreFetch, seedCloudServer } from './fixtures'

const testDb = useTestDatabase()

afterEach(restoreFetch)

type Granted = { sessionId: string }

type SignedIn = { sessionId: string; server: string; pendingId: string }

const handlerOver = (args: {
  db: ReturnType<typeof testDb>['db']
  onGranted?: ((granted: Granted) => Promise<void>) | undefined
  onSignedIn?: ((signedIn: SignedIn) => Promise<void>) | undefined
  heldSessionsOf?: ((server: McpServerGrantRow) => Promise<readonly string[]>) | undefined
}) =>
  mcpOauthCallbackOf({
    db: args.db,
    cipher,
    returns: returnsOver(args.db),
    allowLocalTargets: true,
    ...(args.onGranted === undefined ? {} : { onGranted: args.onGranted }),
    ...(args.onSignedIn === undefined ? {} : { onSignedIn: args.onSignedIn }),
    ...(args.heldSessionsOf === undefined ? {} : { heldSessionsOf: args.heldSessionsOf }),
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

describe('the mcp oauth callback wakes the session that started the sign-in', () => {
  it('posts one notice for the starting session once the grant is stored', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedCloudServer({ db, name: 'posthog' })
    await seedPending({ db, id: 'state-good', mcpServerId: 'srv-posthog' })
    tokenFetch()
    const signedIn: SignedIn[] = []
    const handler = handlerOver({
      db,
      onSignedIn: async (notice) => {
        signedIn.push(notice)
      },
    })

    const outcome = await approve({ handler, query: 'state=state-good&code=code-1' })

    expect(outcome).toBe('connected')
    expect(signedIn).toEqual([{ sessionId: 'ses_1', server: 'posthog', pendingId: 'state-good' }])
  })

  it('posts nothing when the provider callback is replayed', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedCloudServer({ db, name: 'posthog' })
    await seedPending({ db, id: 'state-good', mcpServerId: 'srv-posthog' })
    tokenFetch()
    const signedIn: SignedIn[] = []
    const handler = handlerOver({
      db,
      onSignedIn: async (notice) => {
        signedIn.push(notice)
      },
    })

    expect(await approve({ handler, query: 'state=state-good&code=code-1' })).toBe('connected')
    expect(await approve({ handler, query: 'state=state-good&code=code-1' })).toBe('connected')

    expect(signedIn).toHaveLength(1)
  })

  it('posts nothing for another held session the grant also reaches', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedCloudServer({ db, name: 'posthog' })
    await seedPending({ db, id: 'state-good', mcpServerId: 'srv-posthog' })
    tokenFetch()
    const granted: Granted[] = []
    const signedIn: SignedIn[] = []
    const handler = handlerOver({
      db,
      onGranted: async (grant) => {
        granted.push(grant)
      },
      onSignedIn: async (notice) => {
        signedIn.push(notice)
      },
      heldSessionsOf: async () => ['ses_other'],
    })

    await approve({ handler, query: 'state=state-good&code=code-1' })

    expect(granted).toEqual([{ sessionId: 'ses_1' }, { sessionId: 'ses_other' }])
    expect(signedIn.map((notice) => notice.sessionId)).toEqual(['ses_1'])
  })

  it('still reports the sign-in as connected when the notice cannot be posted', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedCloudServer({ db, name: 'posthog' })
    await seedPending({ db, id: 'state-good', mcpServerId: 'srv-posthog' })
    tokenFetch()
    const handler = handlerOver({
      db,
      onSignedIn: async () => {
        throw new Error('the inbox is down')
      },
    })

    expect(await approve({ handler, query: 'state=state-good&code=code-1' })).toBe('connected')
  })
})
