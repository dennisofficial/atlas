import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EBacklogRefusal, EBacklogState } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import {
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

  beforeEach(async () => {
    captured = []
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
    expect(await outcomeOf('answer', { number: 1, text: 'yes' })).toMatchObject({
      ok: false,
      refusal: EBacklogRefusal.NotAsked,
    })
  })

  it('is closed to another user', async () => {
    await add('first')
    expect((await query('list', {}, 's2')).status).toBe(404)
    expect((await query('read', { number: 1 }, 's2')).status).toBe(404)
    expect((await mutate('start', { number: 1 }, 's2')).status).toBe(404)
    expect((await query('read', { number: 9 })).status).toBe(404)
  })
})
