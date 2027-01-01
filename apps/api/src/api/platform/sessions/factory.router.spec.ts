import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EJobKind, EMergePolicy } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import {
  factoryListOutputSchema,
  factoryViewSchema,
  routinePromptOutputSchema,
  routineSchema,
} from '@dltech/atlas-protocol'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import request from 'supertest'

import { SESSION_VERIFIER } from '../../../_core/ports/session-verifier'
import { SessionMiddleware } from '../../../_module/session/session.middleware'
import {
  as,
  createMiddlewareApp,
  UNTHROTTLED_RATE_LIMIT,
} from '../../../_module/trpc/trpc-middleware.fixture'
import { FactoryRouter } from './factory.router'
import { FactoryService } from './factory.service'
import { ProjectAccess } from './project-access'
import { RoutinesRouter } from './routines.router'
import { RoutinesService } from './routines.service'

const USERS: Record<string, string> = { s1: 'user-a', s2: 'user-b' }
const projectId = 'prj-a'
const REPO = 'acme/app'

const dataOf = (body: unknown): unknown => {
  if (typeof body !== 'object' || body === null) return undefined
  const result: unknown = Reflect.get(body, 'result')
  if (typeof result !== 'object' || result === null) return undefined
  return Reflect.get(result, 'data')
}

describe('FactoryRouter', () => {
  useTestDatabase()
  let app: NestExpressApplication

  const mutate = (procedure: string, input: object, token = 's1') =>
    request(app.getHttpServer()).post(`/v1/trpc/${procedure}`).set(as(token)).send(input)

  const query = (procedure: string, input: object, token = 's1') =>
    request(app.getHttpServer())
      .get(`/v1/trpc/${procedure}?input=${encodeURIComponent(JSON.stringify(input))}`)
      .set(as(token))

  const turnOn = async (extra: object = {}) =>
    factoryViewSchema.parse(
      dataOf(
        (
          await mutate('factory.turnOn', {
            projectId,
            timezone: 'Europe/London',
            jobs: [{ kind: EJobKind.TestHealth }],
            ...extra,
          })
        ).body,
      ),
    )

  beforeEach(async () => {
    for (const id of ['user-a', 'user-b']) await seedUser({ db, id })
    await db.orm.public.Project.create({
      id: projectId,
      name: 'Atlas',
      ownerUserId: 'user-a',
      createdById: 'user-a',
      repo: REPO,
    })
    const plane = new ControlPlane({ store: new PostgresControlStore(db) })
    app = await createMiddlewareApp({
      rateLimit: UNTHROTTLED_RATE_LIMIT,
      providers: [
        FactoryRouter,
        FactoryService,
        RoutinesRouter,
        RoutinesService,
        SessionMiddleware,
        { provide: ControlPlane, useValue: plane },
        { provide: ProjectAccess, useValue: {} },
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

  it('turns a factory on, changes it, reads it and turns it off', async () => {
    const on = await turnOn()
    expect(on.factory).toEqual({ enabled: true })
    expect(on.jobs.map((job) => job.routine.jobKind)).toEqual([EJobKind.TestHealth])

    const changed = await mutate('factory.update', {
      projectId,
      openWorkLimit: 5,
      repositories: [{ repo: REPO, policy: EMergePolicy.WhenGreen }],
    })
    expect(factoryViewSchema.parse(dataOf(changed.body)).openWorkLimit).toBe(5)

    const read = await query('factory.read', { projectId })
    expect(factoryViewSchema.parse(dataOf(read.body)).repositories).toEqual([
      { repo: REPO, policy: EMergePolicy.WhenGreen },
    ])

    const off = await mutate('factory.turnOff', { projectId })
    expect(factoryViewSchema.parse(dataOf(off.body)).factory).toEqual({ enabled: false })
  })

  it('lists the factories of the caller only', async () => {
    await turnOn()

    const mine = await query('factory.list', {})
    const theirs = await query('factory.list', {}, 's2')

    expect(factoryListOutputSchema.parse(dataOf(mine.body)).projects).toMatchObject([
      { projectId, projectName: 'Atlas', factory: { enabled: true } },
    ])
    expect(factoryListOutputSchema.parse(dataOf(theirs.body))).toEqual({
      projects: [],
      decisions: [],
      decisionsTotal: 0,
    })
  })

  it('adds a job and shows what it will be told', async () => {
    await turnOn()

    const added = await mutate('factory.addJob', {
      projectId,
      timezone: 'UTC',
      kind: EJobKind.Custom,
      name: 'Changelog',
      instructions: 'Write the changelog.',
      cron: '0 1 * * *',
    })
    const { routineId } = routineSchema.parse(dataOf(added.body))
    const shown = await query('routines.runPrompt', { routineId })

    const { prompt } = routinePromptOutputSchema.parse(dataOf(shown.body))
    expect(prompt).toContain('## Your job: Changelog\nWrite the changelog.')
  })

  it('answers not found for the factory and the prompt of another user', async () => {
    const [job] = (await turnOn()).jobs

    await query('factory.read', { projectId }, 's2').expect(404)
    await mutate('factory.turnOff', { projectId }, 's2').expect(404)
    await query('routines.runPrompt', { routineId: job?.routine.routineId }, 's2').expect(404)
  })

  it('answers a bad request for what the factory refuses', async () => {
    const before = await mutate('factory.update', { projectId, openWorkLimit: 2 })
    expect(before.status).toBe(400)

    await turnOn()

    await mutate('factory.addJob', {
      projectId,
      timezone: 'UTC',
      kind: EJobKind.TestHealth,
    }).expect(400)
    await mutate('factory.turnOn', {
      projectId,
      timezone: 'Mars/Olympus',
      jobs: [{ kind: EJobKind.Dependencies }],
    }).expect(400)
  })
})
