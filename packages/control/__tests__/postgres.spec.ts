import { afterAll, expect, it } from 'bun:test'
import pg from 'pg'

import { useTestDatabase } from '@dltech/atlas-db/testing'
import { PG_PRESENCE_LOCK_NAMESPACE } from '@dltech/atlas-protocol'

import {
  describeControlPlaneBacklog,
  describeControlPlaneBacklogAnswers,
  describeControlPlaneBacklogPullRequests,
  describeControlPlaneBacklogClaimEnds,
  describeControlPlaneBacklogClaims,
  describeControlPlaneBacklogReceipts,
  describeControlPlaneBacklogStart,
  describeControlPlaneBlobs,
  describeControlPlaneCheckpoints,
  describeControlPlaneChanges,
  describeControlPlaneContextFiles,
  describeControlPlaneContextRestore,
  describeControlPlaneFactory,
  describeControlPlaneFactoryReads,
  describeControlPlaneFactoryRepeats,
  describeControlPlaneFactoryRuns,
  describeControlPlaneClaimCommands,
  describeControlPlaneClaimNext,
  describeControlPlaneClaims,
  describeControlPlaneConformance,
  describeControlPlanePeerMessages,
  describeControlPlanePeers,
  describeControlPlanePresence,
  describeControlPlaneBoundedReads,
  describeControlPlaneReads,
  describeControlPlaneRoutineKpis,
  describeControlPlaneRoutines,
  describeControlPlaneSessionBuckets,
  describeControlPlaneSessionArchive,
  describeControlPlaneSessionArchiveStop,
  describeControlPlaneMcpTaskLinks,
  describeControlPlaneMcpTasks,
  describeControlPlaneSessions,
  describeControlPlaneSpawnedArchive,
  describeControlPlaneSessionTitles,
  describeControlPlaneFirstMessageText,
  describeControlPlaneTailBase,
  describeControlPlaneViews,
  describeControlPlaneWakes,
  describeControlPlaneWorktreeChanges,
} from '../src/testing/conformance'
import { ControlPlane } from '../src/control-plane'
import type { PrStateRow, RoutineRow } from '../src/port'
import { PostgresControlStore } from '../src/postgres'
import { useSessionNotifications } from './session-notifications'

const testDb = useTestDatabase()
const notifications = useSessionNotifications(testDb)

const lockClients: pg.Client[] = []

afterAll(async () => {
  for (const client of lockClients.splice(0)) await client.end().catch(() => undefined)
})

const holdLock = async (args: {
  hostId: number
  fn: string
  url?: string | undefined
}): Promise<() => Promise<void>> => {
  const client = new pg.Client(args.url ?? testDb().url)
  lockClients.push(client)
  await client.connect()
  await client.query(`SELECT ${args.fn}($1, $2)`, [PG_PRESENCE_LOCK_NAMESPACE, args.hostId])
  return () => client.end()
}

let lastHostId = 0

const conformanceParams = {
  name: 'postgres',
  makeStore: () => new PostgresControlStore(testDb().db),
  reset: async () => {
    await notifications.clear()
    await testDb().pool.query(
      `INSERT INTO "public"."User" ("id", "name", "email", "active", "createdAt", "updatedAt")
       VALUES ('user-1', 'user-1', 'user-1@test.local', true, now(), now())`,
    )
  },
  wakes: async (sessionId: string) => {
    const { wakes } = await notifications.heard()
    return wakes.filter((wake) => wake === sessionId).length
  },
  changes: async (sessionId: string) => {
    const { changes } = await notifications.heard()
    return changes.filter((change) => change.sessionId === sessionId)
  },
  nextHostId: async () => {
    lastHostId += 1
    return lastHostId
  },
  holdPresence: (hostId: number) => holdLock({ hostId, fn: 'pg_advisory_lock' }),
  seedProject: async (project: { projectId: string; name: string }) => {
    await testDb().pool.query(
      `INSERT INTO "public"."Project" ("id", "name", "ownerUserId", "createdAt", "updatedAt")
       VALUES ($1, $2, 'user-1', now(), now())`,
      [project.projectId, project.name],
    )
  },
  forgetSession: async (sessionId: string) => {
    await testDb().pool.query('DELETE FROM "public"."Session" WHERE "id" = $1', [sessionId])
  },
  backlogChanges: async (projectId: string) => {
    const { backlogs } = await notifications.heard()
    return backlogs.filter((change) => change.projectId === projectId && change.userId === 'user-1')
      .length
  },
  routineChanges: async (projectId: string) => {
    const { routines } = await notifications.heard()
    return routines.filter((change) => change.projectId === projectId && change.userId === 'user-1')
      .length
  },
  setBacklogLimit: async (params: { projectId: string; limit: number }) => {
    await testDb().pool.query('UPDATE "public"."Project" SET "backlogLimit" = $2 WHERE "id" = $1', [
      params.projectId,
      params.limit,
    ])
  },
  seedPrState: async (row: PrStateRow) => {
    await testDb().pool.query(
      `INSERT INTO "GithubPrState" ("repoFullName", "prNumber", "title", "url", "state", "headBranch", "headRepoFullName", "headSha", "checksRunning", "checksPassed", "checksFailed", "mergeable", "updatedAt", "closedAt", "mergedAt")
       VALUES ($1, $2, $3, 'https://x', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        row.repo,
        row.number,
        row.title,
        row.state,
        row.headBranch ?? 'feat',
        row.headRepoFullName ?? null,
        row.headSha,
        row.checksRunning,
        row.checksPassed,
        row.checksFailed,
        row.mergeable,
        row.updatedAt,
        row.closedAt ?? null,
        row.mergedAt ?? null,
      ],
    )
  },
}

describeControlPlaneConformance(conformanceParams)
describeControlPlaneBacklog(conformanceParams)
describeControlPlaneBacklogClaims(conformanceParams)
describeControlPlaneBacklogAnswers(conformanceParams)
describeControlPlaneBacklogPullRequests(conformanceParams)
describeControlPlaneBacklogClaimEnds(conformanceParams)
describeControlPlaneBacklogReceipts(conformanceParams)
describeControlPlaneBacklogStart(conformanceParams)
describeControlPlaneRoutineKpis(conformanceParams)
describeControlPlaneSessions(conformanceParams)
describeControlPlaneSessionBuckets(conformanceParams)
describeControlPlaneSessionArchive(conformanceParams)
describeControlPlaneSessionArchiveStop(conformanceParams)
describeControlPlaneMcpTasks(conformanceParams)
describeControlPlaneMcpTaskLinks(conformanceParams)
describeControlPlaneSpawnedArchive(conformanceParams)
describeControlPlanePeers(conformanceParams)
describeControlPlanePeerMessages(conformanceParams)
describeControlPlaneSessionTitles(conformanceParams)
describeControlPlaneFirstMessageText(conformanceParams)
describeControlPlaneReads(conformanceParams)
describeControlPlaneBoundedReads(conformanceParams)
describeControlPlaneTailBase(conformanceParams)
describeControlPlaneClaims(conformanceParams)
describeControlPlaneClaimNext(conformanceParams)
describeControlPlaneClaimCommands(conformanceParams)
describeControlPlaneBlobs(conformanceParams)
describeControlPlaneCheckpoints(conformanceParams)
describeControlPlaneWakes(conformanceParams)
describeControlPlaneChanges(conformanceParams)
describeControlPlaneContextFiles(conformanceParams)
describeControlPlaneContextRestore(conformanceParams)
describeControlPlaneViews(conformanceParams)
describeControlPlaneWorktreeChanges(conformanceParams)

const factoryParams = {
  ...conformanceParams,
  setProjectRepos: async (params: { projectId: string; repos: string[] }) => {
    const [repo, ...others] = params.repos
    await testDb().pool.query(
      'UPDATE "public"."Project" SET "repo" = $2, "additionalRepos" = $3 WHERE "id" = $1',
      [params.projectId, repo, JSON.stringify(others.map((name) => ({ repo: name })))],
    )
  },
  addAccessName: async (params: { projectId: string; name: string }) => {
    await testDb().pool.query(
      `INSERT INTO "public"."ProjectAccessGrant" ("id", "projectId", "name", "createdAt", "updatedAt")
       VALUES ($1, $2, $1, now(), now())`,
      [params.name, params.projectId],
    )
  },
  setUserSetting: async (params: { userId: string; key: string; value: string }) => {
    await testDb().pool.query(
      `INSERT INTO "public"."CloudSetting" ("id", "userId", "key", "value", "createdAt", "updatedAt")
       VALUES ($2, $1, $2, $3, now(), now())`,
      [params.userId, params.key, params.value],
    )
  },
}

describeControlPlaneFactory(factoryParams)
describeControlPlaneFactoryReads(factoryParams)
describeControlPlaneFactoryRepeats(factoryParams)
describeControlPlaneFactoryRuns(factoryParams)

describeControlPlaneRoutines({
  ...conformanceParams,
  seedRoutine: async (row: RoutineRow) => {
    await testDb().pool.query(
      `INSERT INTO "public"."Routine" ("id", "userId", "projectId", "name", "prompt", "cron", "timezone", "enabled", "modelRef", "modelEffort", "modelFast", "nextRunAt", "lastRunAt", "lastSessionId", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        row.routineId,
        row.userId,
        row.projectId,
        row.name,
        row.prompt,
        row.cron,
        row.timezone,
        row.enabled,
        row.modelRef,
        row.modelEffort,
        row.modelFast,
        row.nextRunAt,
        row.lastRunAt,
        row.lastSessionId,
        row.createdAt,
        row.updatedAt,
      ],
    )
  },
})

describeControlPlanePresence({
  ...conformanceParams,
  holdShared: (hostId) => holdLock({ hostId, fn: 'pg_advisory_lock_shared' }),
})

it('a presence lock held in another database of the cluster is not present here', async () => {
  const other = new URL(testDb().url)
  other.pathname = '/atlas_test'
  lastHostId += 1
  const hostId = lastHostId
  const release = await holdLock({ hostId, fn: 'pg_advisory_lock', url: other.toString() })
  try {
    const plane = new ControlPlane({ store: new PostgresControlStore(testDb().db) })
    expect(await plane.hostPresent({ hostId })).toBe(false)
  } finally {
    await release()
  }
})

it('keeps one row when two sessions record the same head target at once', async () => {
  const db = testDb().db
  await db.orm.public.User.upsert({
    create: { id: 'usr_race', name: 'race', email: 'race@test.local' },
    update: {},
    conflictOn: { id: 'usr_race' },
  })
  const target = {
    userId: 'usr_race',
    kind: 'head' as const,
    repoFullName: 'compai/app',
    branch: 'feat',
    prNumber: null,
    liveUntil: new Date(Date.now() + 60_000).toISOString(),
  }

  await Promise.all([
    new PostgresControlStore(db).transact((tx) => tx.upsertTrackingTarget(target)),
    new PostgresControlStore(db).transact((tx) => tx.upsertTrackingTarget(target)),
  ])

  const rows = await db.orm.public.GithubTrackingTarget.where({ userId: 'usr_race' }).all()
  expect(rows).toHaveLength(1)
})
