import { describe, expect, it } from 'bun:test'

import { ESubscriptionActor, ESubscriptionEnd, INBOX_KIND_RECORD } from '@dltech/atlas-core'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { NO_EXPIRY_AT, PostgresControlStore } from '../src/postgres'
import { endSubscriptionsIn } from '../src/subscription-endings'

const REPO = 'github.com/acme/atlas'

describe('subscription rows on postgres', () => {
  const testDb = useTestDatabase()

  const plane = () => new ControlPlane({ store: new PostgresControlStore(testDb().db) })

  const seeded = async () => {
    const control = plane()
    const suffix = crypto.randomUUID()
    const userId = `user-sub-${suffix}`
    await seedUser({ db: testDb().db, id: userId })
    await control.createSession({
      sessionId: `session-sub-${suffix}`,
      userId,
      projectId: null,
      mainThreadId: `thread-sub-${suffix}`,
    })
    return {
      plane: control,
      userId,
      sessionId: `session-sub-${suffix}`,
      threadId: `thread-sub-${suffix}`,
    }
  }

  it('round-trips a row and its record through a real transaction', async () => {
    const { plane: control, sessionId, threadId } = await seeded()
    const result = await control.subscribe({
      sessionId,
      threadId,
      provider: 'github.pull-request',
      target: { repo: REPO, number: 7 },
      label: 'acme/atlas#7',
      events: ['check_run'],
      lease: { repo: REPO, subject: { kind: 'pull-request', number: 7 } },
      by: ESubscriptionActor.Agent,
    })

    expect(result.existed).toBe(false)
    expect(await control.listSubscriptions({ sessionId })).toEqual([result.subscription])
    const records = (
      await control.readInbox({ sessionId, afterId: 0, limit: 10, forThread: null })
    ).filter((entry) => entry.kind === INBOX_KIND_RECORD)
    expect(records).toHaveLength(1)
    expect(JSON.parse(records[0]?.payload ?? '{}')).toMatchObject({
      event: { type: 'subscription-created', subscriptionId: result.subscription.id },
    })

    const repeated = await control.subscribe({
      sessionId,
      threadId,
      provider: 'github.pull-request',
      target: { repo: REPO, number: 7 },
      label: 'acme/atlas#7',
      events: ['check_run'],
      lease: { repo: REPO, subject: { kind: 'pull-request', number: 7 } },
      by: ESubscriptionActor.Agent,
    })
    expect([repeated.existed, repeated.updated]).toEqual([true, false])

    const changed = await control.subscribe({
      sessionId,
      threadId,
      provider: 'github.pull-request',
      target: { repo: REPO, number: 7 },
      label: 'acme/atlas#7',
      events: ['push'],
      lease: { repo: REPO, subject: { kind: 'pull-request', number: 7 } },
      by: ESubscriptionActor.Agent,
    })
    expect([changed.existed, changed.updated]).toEqual([true, true])
    expect((await control.listSubscriptions({ sessionId }))[0]?.events).toEqual(['push'])

    expect(
      await control.unsubscribe({
        sessionId,
        subscriptionId: result.subscription.id,
        by: ESubscriptionActor.Operator,
        reason: ESubscriptionEnd.Unsubscribed,
      }),
    ).toEqual({ ended: true })
    expect(await control.listSubscriptions({ sessionId })).toEqual([])
  })

  it('lists a row the append hook wrote before the row columns existed', async () => {
    const store = new PostgresControlStore(testDb().db)
    const control = new ControlPlane({ store })
    const suffix = crypto.randomUUID()
    const sessionId = `session-legacy-${suffix}`
    const threadId = `thread-legacy-${suffix}`
    const userId = `user-legacy-${suffix}`
    await seedUser({ db: testDb().db, id: userId })
    await control.createSession({
      sessionId,
      userId,
      projectId: null,
      mainThreadId: threadId,
    })
    await store.transact((tx) =>
      tx.upsertSubscriptionLease({
        userId,
        threadId,
        repo: REPO,
        subject: { kind: 'pull-request', number: 11 },
        events: [],
        expiresAt: '2026-11-23T00:00:00.000Z',
      }),
    )

    expect(await control.listSubscriptions({ sessionId })).toMatchObject([
      { provider: 'github.pull-request', label: 'acme/atlas#11', createdAt: expect.any(String) },
    ])
  })

  it('keys a lease on the lowercased repo without its github.com prefix', async () => {
    const { userId, threadId } = await seeded()
    const store = new PostgresControlStore(testDb().db)
    const leaseOf = (params: { repo: string; number: number }) => ({
      userId,
      threadId,
      repo: params.repo,
      subject: { kind: 'pull-request' as const, number: params.number },
    })
    const repoOf = async (number: number) =>
      (
        await testDb()
          .db.orm.public.GithubSubscription.where({ threadId, prNumber: number })
          .first()
      )?.repoFullName

    await store.transact(async (tx) => {
      await tx.upsertSubscriptionLease({
        ...leaseOf({ repo: 'GitHub.COM/Acme/Atlas', number: 21 }),
        events: [],
        expiresAt: '2100-01-01T00:00:00.000Z',
      })
      await tx.upsertSubscriptionLease({
        ...leaseOf({ repo: 'GitLab.com/Acme/Atlas', number: 22 }),
        events: [],
        expiresAt: '2100-01-01T00:00:00.000Z',
      })
      await tx.upsertSubscriptionLease({
        ...leaseOf({ repo: 'Acme/github.com/Atlas', number: 23 }),
        events: [],
        expiresAt: '2100-01-01T00:00:00.000Z',
      })
    })

    expect([await repoOf(21), await repoOf(22), await repoOf(23)]).toEqual([
      'acme/atlas',
      'gitlab.com/acme/atlas',
      'acme/github.com/atlas',
    ])
    expect(
      await store.transact((tx) =>
        tx.deleteSubscriptionLease(leaseOf({ repo: 'acme/ATLAS', number: 21 })),
      ),
    ).toBe(true)
    expect(
      await store.transact((tx) =>
        tx.deleteSubscriptionLease(leaseOf({ repo: 'Acme/Atlas', number: 22 })),
      ),
    ).toBe(false)
    expect(await repoOf(21)).toBeUndefined()
  })

  it('lets only one of two concurrent subscribes insert the row', async () => {
    const { plane: control, sessionId, threadId } = await seeded()
    const subscribe = () =>
      control.subscribe({
        sessionId,
        threadId,
        provider: 'github.pull-request',
        target: { repo: REPO, number: 7 },
        label: 'acme/atlas#7',
        events: ['check_run'],
        lease: { repo: REPO, subject: { kind: 'pull-request', number: 7 } },
        by: ESubscriptionActor.Agent,
      })

    const results = await Promise.all([subscribe(), subscribe()])

    expect(results.map((result) => result.existed).sort()).toEqual([false, true])
    expect(new Set(results.map((result) => result.subscription.id)).size).toBe(1)
    expect(await control.listSubscriptions({ sessionId })).toHaveLength(1)
    const records = (
      await control.readInbox({ sessionId, afterId: 0, limit: 10, forThread: null })
    ).filter((entry) => entry.kind === INBOX_KIND_RECORD)
    expect(records).toHaveLength(1)
  })

  it('keeps a row renewed between the sweep selection and its delete', async () => {
    const { plane: control, userId, sessionId, threadId } = await seeded()
    await new PostgresControlStore(testDb().db).transact((tx) =>
      tx.upsertSubscriptionLease({
        userId,
        threadId,
        repo: REPO,
        subject: { kind: 'pull-request', number: 7 },
        events: [],
        expiresAt: '2020-01-01T00:00:00.000Z',
      }),
    )
    const renewed = await control.subscribe({
      sessionId,
      threadId,
      provider: 'github.pull-request',
      target: { repo: REPO, number: 7 },
      label: 'acme/atlas#7',
      events: [],
      lease: { repo: REPO, subject: { kind: 'pull-request', number: 7 } },
      by: ESubscriptionActor.Agent,
    })

    const ended = await new PostgresControlStore(testDb().db).transact((tx) =>
      endSubscriptionsIn({
        tx,
        rows: [{ subscriptionId: renewed.subscription.id, threadId }],
        by: ESubscriptionActor.Clock,
        reason: ESubscriptionEnd.Expired,
        at: '2026-11-22T12:00:00.000Z',
        endedBefore: '2026-11-22T12:00:00.000Z',
      }),
    )

    expect(ended).toBe(0)
    expect(await control.listSubscriptions({ sessionId })).toHaveLength(1)
  })

  it('keeps a row with no expiry past a far future sweep and reads back no expiry', async () => {
    const { plane: control, sessionId, threadId } = await seeded()
    const written = await control.subscribe({
      sessionId,
      threadId,
      provider: 'github.pull-request',
      target: { repo: REPO, number: 7 },
      label: 'acme/atlas#7',
      events: [],
      lease: { repo: REPO, subject: { kind: 'pull-request', number: 7 } },
      by: ESubscriptionActor.Agent,
    })
    const ended = await new PostgresControlStore(testDb().db).transact((tx) =>
      endSubscriptionsIn({
        tx,
        rows: [{ subscriptionId: written.subscription.id, threadId }],
        by: ESubscriptionActor.Clock,
        reason: ESubscriptionEnd.Expired,
        at: '2100-01-01T00:00:00.000Z',
        endedBefore: '2100-01-01T00:00:00.000Z',
      }),
    )

    expect(ended).toBe(0)
    expect(await control.listSubscriptions({ sessionId })).toMatchObject([
      { id: written.subscription.id },
    ])
    const row = await testDb()
      .db.orm.public.GithubSubscription.where({ id: written.subscription.id })
      .first()
    expect(row?.expiresAt.toISOString()).toBe(NO_EXPIRY_AT.toISOString())
    expect(row?.liveUntil.toISOString()).toBe(NO_EXPIRY_AT.toISOString())
    expect(row?.deadline).toBeNull()
  })

  it('releases the tracking target when the last subscriber unsubscribes', async () => {
    const { plane: control, sessionId, threadId, userId } = await seeded()
    const written = await control.subscribe({
      sessionId,
      threadId,
      provider: 'github.pull-request',
      target: { repo: REPO, number: 7 },
      label: 'acme/atlas#7',
      events: [],
      lease: { repo: REPO, subject: { kind: 'pull-request', number: 7 } },
      by: ESubscriptionActor.Agent,
    })
    const target = () =>
      testDb()
        .db.orm.public.GithubTrackingTarget.where({
          userId,
          kind: 'pull-request',
          repoFullName: 'acme/atlas',
          branch: '',
          prNumber: 7,
        })
        .first()
    expect((await target())?.liveUntil.toISOString()).toBe(NO_EXPIRY_AT.toISOString())

    await control.unsubscribe({
      sessionId,
      subscriptionId: written.subscription.id,
      by: ESubscriptionActor.Operator,
      reason: ESubscriptionEnd.Unsubscribed,
    })

    expect((await target())?.liveUntil.getTime()).toBeLessThan(Date.now() + 60_000)
  })
})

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
