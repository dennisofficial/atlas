import { useTestDatabase } from '@dltech/atlas-db/testing'
import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { ELogSeverity, LogPort, type LogEntry } from '@dltech/atlas-observability'
import { afterEach, describe, expect, it } from 'bun:test'

import { seedOwner } from '../../config/__tests__/config-reader.fixture'
import { mcpOauthCallbackOf } from '../callback'
import { heldSessionsReachedBy } from '../held-sessions'
import type { McpReturnScreen } from '../types'
import { returnsOver, seedPending, tokenFetch, SESSION_ON_WEB } from './callback.fixture'
import { cipher, restoreFetch, seedCloudServer } from './fixtures'

const testDb = useTestDatabase()

afterEach(restoreFetch)

class RecordingLog extends LogPort {
  readonly entries: LogEntry[] = []

  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

type TestDb = ReturnType<typeof testDb>['db']

const HOLDER_HOST = 7

const seedSession = async (args: {
  db: TestDb
  id: string
  userId: string
  projectId: string | null
  held: boolean
}): Promise<void> => {
  await new ControlPlane({ store: new PostgresControlStore(args.db) }).createSession({
    sessionId: args.id,
    userId: args.userId,
    projectId: args.projectId,
    mainThreadId: `t-${args.id}`,
  })
  if (!args.held) return
  await args.db.orm.public.Lease.where({ sessionId: args.id }).updateAndCount({
    holderHostId: HOLDER_HOST,
  })
}

const seedWorld = async (db: TestDb): Promise<void> => {
  await seedOwner(db)
  await db.orm.public.User.create({ id: 'user-2', name: 'o', email: 'o@test.local' })
  await db.orm.public.ProjectGroup.create({ id: 'grp-1', userId: 'user-1', name: 'Group' })
  await db.orm.public.Project.where({ id: 'proj-1' }).updateAndCount({ groupId: 'grp-1' })
  await db.orm.public.Project.create({ id: 'proj-2', name: 'q', ownerUserId: 'user-1' })
  await db.orm.public.Lease.where({ sessionId: 's-1' }).updateAndCount({
    holderHostId: HOLDER_HOST,
  })
  const base = { db, userId: 'user-1' }
  await seedSession({ ...base, id: 's-user-only', projectId: null, held: true })
  await seedSession({ ...base, id: 's-proj-2', projectId: 'proj-2', held: true })
  await seedSession({ ...base, id: 's-unheld', projectId: 'proj-1', held: false })
  await seedSession({ db, id: 's-other', userId: 'user-2', projectId: null, held: true })
}

const signInFrom = async (args: {
  db: TestDb
  screen: McpReturnScreen
  serverId: string
  onGranted: (granted: { sessionId: string }) => Promise<void>
  log?: LogPort
}): Promise<string | null> => {
  await seedPending({
    db: args.db,
    id: 'state-reach',
    mcpServerId: args.serverId,
    target: { ...SESSION_ON_WEB, screen: args.screen },
  })
  tokenFetch()
  const handler = mcpOauthCallbackOf({
    db: args.db,
    cipher,
    returns: returnsOver(args.db),
    allowLocalTargets: true,
    onGranted: args.onGranted,
    ...(args.log === undefined ? {} : { log: args.log }),
    heldSessionsOf: (server) => heldSessionsReachedBy({ db: args.db, server }),
  })
  const answer = await handler({ query: new URLSearchParams('state=state-reach&code=code-1') })
  return new URL(answer.location).searchParams.get('atlasReturn')
}

const notifiedBy = async (args: {
  db: TestDb
  screen: McpReturnScreen
  serverId: string
}): Promise<string[]> => {
  const notified: string[] = []
  const outcome = await signInFrom({
    ...args,
    onGranted: async ({ sessionId }) => {
      notified.push(sessionId)
    },
  })
  expect(outcome).toBe('connected')
  return notified.sort()
}

describe('a settings sign-in reaches the held sessions that use the server', () => {
  it('reaches every held session of the user for a user server', async () => {
    const { db } = testDb()
    await seedWorld(db)
    await seedCloudServer({ db, name: 'vercel', id: 'srv-user', scope: { userId: 'user-1' } })

    const notified = await notifiedBy({
      db,
      screen: { kind: 'settings', scope: 'user' },
      serverId: 'srv-user',
    })

    expect(notified).toEqual(['s-1', 's-proj-2', 's-user-only'])
  })

  it('skips a session where a project server of the same name takes over', async () => {
    const { db } = testDb()
    await seedWorld(db)
    await seedCloudServer({ db, name: 'vercel', id: 'srv-user', scope: { userId: 'user-1' } })
    await seedCloudServer({ db, name: 'vercel', id: 'srv-proj', scope: { projectId: 'proj-1' } })

    const notified = await notifiedBy({
      db,
      screen: { kind: 'settings', scope: 'user' },
      serverId: 'srv-user',
    })

    expect(notified).toEqual(['s-proj-2', 's-user-only'])
  })

  it('reaches the held sessions of the projects in the group for a group server', async () => {
    const { db } = testDb()
    await seedWorld(db)
    await seedCloudServer({ db, name: 'vercel', id: 'srv-group', scope: { groupId: 'grp-1' } })

    const notified = await notifiedBy({
      db,
      screen: { kind: 'settings', scope: 'group', id: 'grp-1' },
      serverId: 'srv-group',
    })

    expect(notified).toEqual(['s-1'])
  })

  it('reaches only the held sessions of the project for a project server', async () => {
    const { db } = testDb()
    await seedWorld(db)
    await seedCloudServer({ db, name: 'vercel', id: 'srv-proj', scope: { projectId: 'proj-2' } })

    const notified = await notifiedBy({
      db,
      screen: { kind: 'settings', scope: 'project', id: 'proj-2' },
      serverId: 'srv-proj',
    })

    expect(notified).toEqual(['s-proj-2'])
  })

  it('also tells the session that started the sign-in, once', async () => {
    const { db } = testDb()
    await seedWorld(db)
    await seedCloudServer({ db, name: 'vercel', id: 'srv-user', scope: { userId: 'user-1' } })

    const notified = await notifiedBy({
      db,
      screen: { kind: 'session', id: 's-1' },
      serverId: 'srv-user',
    })

    expect(notified).toEqual(['s-1', 's-proj-2', 's-user-only'])
  })
})

describe('a failed announcement', () => {
  it('logs a warning that names the session and server and holds no secret', async () => {
    const { db } = testDb()
    await seedWorld(db)
    await seedCloudServer({ db, name: 'vercel', id: 'srv-user', scope: { userId: 'user-1' } })
    const log = new RecordingLog()

    const outcome = await signInFrom({
      db,
      screen: { kind: 'settings', scope: 'user' },
      serverId: 'srv-user',
      log,
      onGranted: async () => {
        throw new Error('postgres://user:hunter2@db/atlas?token=secret-token')
      },
    })

    expect(outcome).toBe('connected')
    expect(log.entries).toHaveLength(3)
    expect(log.entries.every((entry) => entry.severity === ELogSeverity.Warn)).toBe(true)
    expect(log.entries.map((entry) => entry.data?.['sessionId']).sort()).toEqual([
      's-1',
      's-proj-2',
      's-user-only',
    ])
    expect(log.entries.every((entry) => entry.data?.['server'] === 'vercel')).toBe(true)
    const text = JSON.stringify(log.entries)
    expect(text).not.toContain('hunter2')
    expect(text).not.toContain('secret-token')
    expect(text).not.toContain('access-token')
  })

  it('logs a warning when the held sessions cannot be looked up', async () => {
    const { db } = testDb()
    await seedWorld(db)
    await seedCloudServer({ db, name: 'vercel', id: 'srv-user', scope: { userId: 'user-1' } })
    await seedPending({
      db,
      id: 'state-reach',
      mcpServerId: 'srv-user',
      target: { ...SESSION_ON_WEB, screen: { kind: 'session', id: 's-1' } },
    })
    tokenFetch()
    const log = new RecordingLog()
    const notified: string[] = []
    const handler = mcpOauthCallbackOf({
      db,
      cipher,
      returns: returnsOver(db),
      allowLocalTargets: true,
      log,
      onGranted: async ({ sessionId }) => {
        notified.push(sessionId)
      },
      heldSessionsOf: async () => {
        throw new Error('lease table gone')
      },
    })

    await handler({ query: new URLSearchParams('state=state-reach&code=code-1') })

    expect(notified).toEqual(['s-1'])
    expect(log.entries).toHaveLength(1)
    expect(log.entries[0]?.severity).toBe(ELogSeverity.Warn)
    expect(log.entries[0]?.data).toEqual({ server: 'vercel' })
  })
})
