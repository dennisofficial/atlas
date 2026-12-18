import { describe, expect, it } from 'bun:test'

import { ESubscriptionActor } from '@dltech/atlas-core'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'

describe('subscription coverage on postgres', () => {
  const testDb = useTestDatabase()

  const coveredRepo = 'acme/covered'
  const uncoveredRepo = 'acme/uncovered'

  const plane = () => new ControlPlane({ store: new PostgresControlStore(testDb().db) })

  const seeded = async () => {
    const control = plane()
    const suffix = crypto.randomUUID()
    const userId = `user-cover-${suffix}`
    await seedUser({ db: testDb().db, id: userId })
    await control.createSession({
      sessionId: `session-cover-${suffix}`,
      userId,
      projectId: null,
      mainThreadId: `thread-cover-${suffix}`,
    })
    return {
      plane: control,
      userId,
      sessionId: `session-cover-${suffix}`,
      threadId: `thread-cover-${suffix}`,
    }
  }

  const coverWithApp = () =>
    testDb().db.orm.public.GithubAppInstallation.create({
      installationId: 4242n,
      accountLogin: 'acme',
      accountType: 'Organization',
      repos: ['Acme/Covered'],
      suspendedAt: null,
    })

  const subscribeTo = (args: {
    plane: ControlPlane
    sessionId: string
    threadId: string
    repo: string
    number: number
    events: readonly string[]
  }) =>
    args.plane.subscribe({
      sessionId: args.sessionId,
      threadId: args.threadId,
      provider: 'github.pull-request',
      target: { repo: args.repo, number: args.number },
      label: `${args.repo}#${args.number}`,
      events: [...args.events],
      lease: { repo: args.repo, subject: { kind: 'pull-request', number: args.number } },
      by: ESubscriptionActor.Agent,
    })

  const pollBackedOf = async (args: { sessionId: string; prNumber: number }) => {
    const row = await testDb()
      .db.orm.public.GithubSubscription.where({
        sessionId: args.sessionId,
        prNumber: args.prNumber,
      })
      .first()
    return row?.pollBacked
  }

  it('writes a subscription on a repo nothing covers as polled', async () => {
    const { plane: control, sessionId, threadId } = await seeded()

    await subscribeTo({
      plane: control,
      sessionId,
      threadId,
      repo: uncoveredRepo,
      number: 7,
      events: [],
    })

    expect(await pollBackedOf({ sessionId, prNumber: 7 })).toBe(true)
  })

  it('writes a subscription on an app-covered repo as webhook-backed', async () => {
    const { plane: control, sessionId, threadId } = await seeded()
    await coverWithApp()

    await subscribeTo({
      plane: control,
      sessionId,
      threadId,
      repo: coveredRepo,
      number: 8,
      events: [],
    })

    expect(await pollBackedOf({ sessionId, prNumber: 8 })).toBe(false)
  })

  it('rewrites the flag when the app starts covering the repo', async () => {
    const { plane: control, sessionId, threadId } = await seeded()
    await subscribeTo({
      plane: control,
      sessionId,
      threadId,
      repo: coveredRepo,
      number: 9,
      events: [],
    })
    expect(await pollBackedOf({ sessionId, prNumber: 9 })).toBe(true)

    await coverWithApp()
    await subscribeTo({
      plane: control,
      sessionId,
      threadId,
      repo: coveredRepo,
      number: 9,
      events: ['check_run'],
    })

    expect(await pollBackedOf({ sessionId, prNumber: 9 })).toBe(false)
  })

  it('writes a lease-backed subscription on an app-covered repo as webhook-backed', async () => {
    const { userId, threadId } = await seeded()
    await coverWithApp()

    await new PostgresControlStore(testDb().db).transact((tx) =>
      tx.upsertSubscriptionLease({
        userId,
        threadId,
        repo: coveredRepo,
        subject: { kind: 'pull-request', number: 11 },
        events: [],
        expiresAt: '2100-01-01T00:00:00.000Z',
      }),
    )

    const row = await testDb()
      .db.orm.public.GithubSubscription.where({ threadId, prNumber: 11 })
      .first()
    expect(row?.pollBacked).toBe(false)
  })
})
