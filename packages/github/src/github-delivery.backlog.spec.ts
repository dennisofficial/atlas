import { beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EBacklogActor, EBacklogEntryKind, EBacklogState } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { prepareDelivery, PULL_REQUEST_PAYLOAD, serviceWith } from './github-delivery.fixture'

const SCOPE = { userId: 'usr-a', projectId: 'project-a' }
const SESSION = { kind: EBacklogActor.Session as const, sessionId: 'session-a' }

const delivery = (over: {
  action: string
  state: string
  updatedAt: string
  mergedAt?: string
}) => ({
  event: 'pull_request',
  payload: {
    ...PULL_REQUEST_PAYLOAD,
    action: over.action,
    pull_request: {
      ...PULL_REQUEST_PAYLOAD.pull_request,
      state: over.state,
      updated_at: over.updatedAt,
      merged_at: over.mergedAt ?? null,
    },
  },
})

const OPENED = delivery({ action: 'opened', state: 'open', updatedAt: '2026-11-18T00:00:00Z' })
const CLOSED = delivery({ action: 'closed', state: 'closed', updatedAt: '2026-11-18T01:00:00Z' })
const MERGED = delivery({
  action: 'closed',
  state: 'closed',
  updatedAt: '2026-11-18T01:00:00Z',
  mergedAt: '2026-11-18T01:00:00Z',
})

describe('GithubDeliveryService and the project backlog', () => {
  useTestDatabase()

  let plane: ControlPlane
  let service: ReturnType<typeof serviceWith>['service']

  beforeEach(async () => {
    await prepareDelivery()
    await db.orm.public.Project.create({
      id: SCOPE.projectId,
      name: 'App',
      ownerUserId: SCOPE.userId,
      createdById: SCOPE.userId,
      repo: null,
    })
    plane = new ControlPlane({ store: new PostgresControlStore(db) })
    service = serviceWith({ tokens: {} }).service
    await plane.createSession({
      ...SCOPE,
      sessionId: SESSION.sessionId,
      title: 'Sweep',
      mainThreadId: 'thread-a',
    })
    await db.orm.public.SessionBranch.create({
      sessionId: SESSION.sessionId,
      headRepo: 'compai/app',
      branch: 'dennis/add-the-thing',
      firstSeenSeq: 1,
      firstSeenAt: new Date(),
    })
    await plane.backlog.add({
      ...SCOPE,
      by: SESSION,
      draft: { title: 'Flaky spec', routineId: null, problem: 'it waits on a clock', evidence: '' },
    })
    await plane.backlog.claim({
      ...SCOPE,
      by: SESSION,
      number: 1,
      sessionId: SESSION.sessionId,
      area: ['src'],
    })
    await service.handle(OPENED)
  })

  const read = async () => {
    const found = await plane.backlog.read({ ...SCOPE, number: 1 })
    if (found === undefined) throw new Error('the item is gone')
    return found
  }

  it('puts the item of the session in review when its pull request opens', async () => {
    expect((await read()).item).toMatchObject({
      state: EBacklogState.InReview,
      sessionId: SESSION.sessionId,
      pullRequest: { repo: 'compai/app', number: 42, state: 'open' },
    })
  })

  it('ships the item when the pull request merges, also after an archive', async () => {
    await plane.setSessionArchived({
      sessionId: SESSION.sessionId,
      archivedAt: new Date().toISOString(),
    })
    await service.handle(MERGED)
    await service.handle(MERGED)
    const { item, entries } = await read()
    expect(item).toMatchObject({ state: EBacklogState.Shipped, sessionId: null })
    expect(entries.filter((entry) => entry.kind === EBacklogEntryKind.Shipped)).toHaveLength(1)
  })

  it('puts the item back with a note when the pull request closes without a merge', async () => {
    await service.handle(CLOSED)
    const { item, entries } = await read()
    expect(item).toMatchObject({ state: EBacklogState.Found, sessionId: null })
    expect(entries.at(-1)).toMatchObject({
      kind: EBacklogEntryKind.PullRequestClosed,
      actor: EBacklogActor.Github,
      note: 'compai/app#42 closed without a merge',
    })
  })
})
