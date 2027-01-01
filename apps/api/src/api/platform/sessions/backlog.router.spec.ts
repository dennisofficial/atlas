import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EBacklogActor, EBacklogChange, EBacklogRefusal, EBacklogState } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import {
  backlogAnswerOutputSchema,
  backlogDecisionsOutputSchema,
  backlogItemViewSchema,
  backlogListOutputSchema,
  backlogOutcomeSchema,
  backlogReadOutputSchema,
  backlogStartOutputSchema,
} from '@dltech/atlas-protocol'
import type { NestExpressApplication } from '@nestjs/platform-express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { PRODUCT_ANALYTICS } from '../../../agent'
import { SESSION_VERIFIER } from '../../../_core/ports/session-verifier'
import { SessionMiddleware } from '../../../_module/session/session.middleware'
import {
  as,
  createMiddlewareApp,
  UNTHROTTLED_RATE_LIMIT,
} from '../../../_module/trpc/trpc-middleware.fixture'
import { PreviewTeardownService } from '../previews/preview-teardown.service'
import { BacklogRouter } from './backlog.router'
import { BacklogService } from './backlog.service'

const USERS: Record<string, string> = { s1: 'user-a', s2: 'user-b' }
const projectId = 'prj-a'

const dataOf = (body: unknown): unknown => {
  if (typeof body !== 'object' || body === null) return undefined
  const result: unknown = Reflect.get(body, 'result')
  if (typeof result !== 'object' || result === null) return undefined
  return Reflect.get(result, 'data')
}

describe('BacklogRouter', () => {
  useTestDatabase()
  let app: NestExpressApplication
  let plane: ControlPlane
  let captured: string[]
  let keptPreviews: string[]

  const mutate = (procedure: string, input: object, token = 's1') =>
    request(app.getHttpServer())
      .post(`/v1/trpc/backlog.${procedure}`)
      .set(as(token))
      .send({ projectId, ...input })

  const query = (procedure: string, input: object = {}, token = 's1') =>
    request(app.getHttpServer())
      .get(
        `/v1/trpc/backlog.${procedure}?input=${encodeURIComponent(JSON.stringify({ projectId, ...input }))}`,
      )
      .set(as(token))

  const add = async (title: string, extra: object = {}) =>
    backlogItemViewSchema.parse(
      dataOf((await mutate('add', { title, problem: `${title} is wrong`, ...extra })).body),
    )

  const outcomeOf = async (procedure: string, input: object) =>
    backlogOutcomeSchema.parse(dataOf((await mutate(procedure, input)).body))

  const decisionsOf = async (token: string) => {
    const reply = await request(app.getHttpServer())
      .get('/v1/trpc/backlog.decisions')
      .set(as(token))
    return backlogDecisionsOutputSchema.parse(dataOf(reply.body))
  }

  beforeEach(async () => {
    captured = []
    keptPreviews = []
    for (const id of ['user-a', 'user-b']) await seedUser({ db, id })
    await db.orm.public.Project.create({
      id: projectId,
      name: 'Atlas',
      ownerUserId: 'user-a',
      createdById: 'user-a',
      repo: null,
    })
    plane = new ControlPlane({ store: new PostgresControlStore(db) })
    app = await createMiddlewareApp({
      rateLimit: UNTHROTTLED_RATE_LIMIT,
      providers: [
        BacklogRouter,
        BacklogService,
        SessionMiddleware,
        { provide: ControlPlane, useValue: plane },
        {
          provide: PRODUCT_ANALYTICS,
          useValue: { capture: ({ event }: { event: string }) => void captured.push(event) },
        },
        {
          provide: PreviewTeardownService,
          useValue: {
            clearDeleting: async ({ podSessionId }: { podSessionId: string }) =>
              void keptPreviews.push(podSessionId),
          },
        },
        {
          provide: SESSION_VERIFIER,
          useValue: {
            async verify(req: { headers: { authorization?: string } }) {
              const token = (req.headers.authorization ?? '').replace(/^Bearer /i, '')
              const userId = USERS[token]
              return userId === undefined
                ? null
                : { userId, sessionId: `auth-${userId}`, email: '' }
            },
          },
        },
      ],
    })
  })

  afterEach(() => app.close())

  it('adds, edits, moves and lists', async () => {
    await add('first')
    await add('second', { place: 'top' })
    const moved = await outcomeOf('update', { number: 1, title: 'renamed', place: { before: 2 } })
    expect(moved).toMatchObject({ ok: true, item: { title: 'renamed' } })
    const listed = backlogListOutputSchema.parse(dataOf((await query('list')).body))
    expect(listed.items.map((item) => item.title)).toEqual(['renamed', 'second'])
  })

  it('drops with a reason, refuses one without, and reopens', async () => {
    await add('first')
    expect((await mutate('update', { number: 1, to: { state: 'dropped' } })).status).toBe(400)
    await outcomeOf('update', { number: 1, to: { state: 'dropped', reason: 'by design' } })
    const read = backlogReadOutputSchema.parse(dataOf((await query('read', { number: 1 })).body))
    expect(read.item).toMatchObject({ state: EBacklogState.Dropped, reason: 'by design' })
    const reopened = await outcomeOf('update', { number: 1, to: { state: 'found' } })
    expect(reopened).toMatchObject({ ok: true, item: { state: EBacklogState.Found } })
  })

  it('links a pull request, and refuses a name that is no repository', async () => {
    await add('first')
    const wrong = { number: 1, pullRequest: { repo: 'acme', number: 7 } }
    expect((await mutate('update', wrong)).status).toBe(400)
    expect(
      await outcomeOf('update', { number: 1, pullRequest: { repo: 'Acme/App', number: 7 } }),
    ).toMatchObject({
      ok: true,
      item: { state: EBacklogState.InReview, pullRequest: { repo: 'acme/app', number: 7 } },
    })
  })

  it('refuses an update that changes nothing', async () => {
    await add('first')
    expect((await mutate('update', { number: 1 })).status).toBe(400)
  })

  it('starts a session once, and names the holder after that', async () => {
    await add('first')
    const started = backlogStartOutputSchema.parse(
      dataOf((await mutate('start', { number: 1 })).body),
    )
    if (!started.ok) throw new Error(started.message)
    expect(await plane.readSession({ sessionId: started.sessionId })).toMatchObject({
      title: 'first',
      projectId,
      userId: 'user-a',
    })
    const again = backlogStartOutputSchema.parse(
      dataOf((await mutate('start', { number: 1 })).body),
    )
    expect(again).toMatchObject({
      ok: false,
      refusal: EBacklogRefusal.Held,
      holder: { sessionId: started.sessionId, title: 'first' },
    })
    expect(captured).toEqual(['session_created'])
    expect(await outcomeOf('release', { number: 1 })).toMatchObject({
      ok: true,
      item: { sessionId: null, state: EBacklogState.Found },
    })
  })

  it('tells that there is no question to answer', async () => {
    await add('first')
    expect(await outcomeOf('answer', { number: 1, askedAt: 'never', text: 'yes' })).toMatchObject({
      ok: false,
      refusal: EBacklogRefusal.NotAsked,
    })
  })

  it('answers a question: the asking session is restored and gets the message', async () => {
    await add('first')
    await plane.createSession({
      sessionId: 'asker',
      userId: 'user-a',
      projectId,
      title: 'Sweep',
      mainThreadId: 'asker-thread',
    })
    await plane.backlog.change({
      userId: 'user-a',
      projectId,
      number: 1,
      by: { kind: EBacklogActor.Session, sessionId: 'asker' },
      changes: [
        {
          type: EBacklogChange.Ask,
          question: {
            question: 'Delete it?',
            options: ['Yes', 'No'],
            recommended: 'Yes',
            why: 'x',
          },
        },
      ],
    })
    await plane.setSessionArchived({
      sessionId: 'asker',
      archivedAt: '2027-01-01T00:00:00.000Z',
    })
    const open = await decisionsOf('s1')
    expect(open.items).toMatchObject([
      { title: 'first', projectName: 'Atlas', sessions: { asked: { title: 'Sweep' } } },
    ])
    expect((await decisionsOf('s2')).items).toEqual([])
    const askedAt = open.items[0]?.decision?.askedAt ?? ''
    expect((await mutate('answer', { number: 1, askedAt: 'old', text: 'no' })).status).toBe(400)
    const answered = backlogAnswerOutputSchema.parse(
      dataOf((await mutate('answer', { number: 1, askedAt, option: 'Yes' })).body),
    )
    expect(answered).toMatchObject({ ok: true, sessionId: 'asker' })
    expect((await plane.readSession({ sessionId: 'asker' }))?.archivedAt).toBeNull()
    expect(captured).toEqual(['session_unarchived'])
    expect(keptPreviews).toEqual(['asker'])
  })

  it('opens a session to talk about an item and leaves the item free', async () => {
    await add('first')
    expect((await mutate('talk', { number: 1 })).status).toBe(400)
    const talked = backlogStartOutputSchema.parse(
      dataOf((await mutate('talk', { number: 1, text: 'Why?' })).body),
    )
    expect(talked).toMatchObject({ ok: true, item: { sessionId: null } })
  })

  it('is closed to another user', async () => {
    await add('first')
    expect((await query('list', {}, 's2')).status).toBe(404)
    expect((await query('read', { number: 1 }, 's2')).status).toBe(404)
    expect((await mutate('start', { number: 1 }, 's2')).status).toBe(404)
    expect((await query('read', { number: 9 })).status).toBe(404)
  })
})
