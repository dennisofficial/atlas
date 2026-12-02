import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import {
  sessionBrowserGetOutputSchema,
  sessionBrowserSchema,
  type BrowserWorkspaceState,
} from '@dltech/atlas-protocol'
import type { NestExpressApplication } from '@nestjs/platform-express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { SESSION_VERIFIER } from '../../../_core/ports/session-verifier'
import { SessionMiddleware } from '../../../_module/session/session.middleware'
import {
  as,
  createMiddlewareApp,
  UNTHROTTLED_RATE_LIMIT,
} from '../../../_module/trpc/trpc-middleware.fixture'
import { SessionBrowserRouter } from './session-browser.router'
import { SessionBrowserService } from './session-browser.service'

const USERS: Record<string, string> = { s1: 'user-a', s2: 'user-b' }

const stateOn = (url: string): BrowserWorkspaceState => ({
  tabs: [{ id: 'tab-1', history: [url], index: 0, viewport: { kind: 'full' }, title: 'Docs' }],
  activeId: 'tab-1',
  nextId: 2,
})

const dataOf = (body: unknown): unknown => {
  if (typeof body !== 'object' || body === null) return undefined
  const result: unknown = Reflect.get(body, 'result')
  if (typeof result !== 'object' || result === null) return undefined
  return Reflect.get(result, 'data')
}

describe('SessionBrowserRouter', () => {
  useTestDatabase()
  let app: NestExpressApplication

  const authed = <T extends request.Test>(call: T, token: string | undefined): T =>
    token === undefined ? call : call.set(as(token))

  const put = (token: string | undefined, input: object) =>
    authed(request(app.getHttpServer()).post('/v1/trpc/sessionBrowser.put'), token).send(input)

  const get = (token: string | undefined, input: object) =>
    authed(
      request(app.getHttpServer()).get(
        `/v1/trpc/sessionBrowser.get?input=${encodeURIComponent(JSON.stringify(input))}`,
      ),
      token,
    )

  beforeEach(async () => {
    for (const id of ['user-a', 'user-b']) await seedUser({ db, id })
    const plane = new ControlPlane({ store: new PostgresControlStore(db) })
    await plane.createSession({
      sessionId: 'ses-a',
      userId: 'user-a',
      projectId: null,
      mainThreadId: 'thr-a',
    })
    await plane.createSession({
      sessionId: 'ses-b',
      userId: 'user-b',
      projectId: null,
      mainThreadId: 'thr-b',
    })
    app = await createMiddlewareApp({
      rateLimit: UNTHROTTLED_RATE_LIMIT,
      providers: [
        SessionBrowserRouter,
        SessionBrowserService,
        SessionMiddleware,
        { provide: ControlPlane, useValue: plane },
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

  it('round-trips the tab state of a session', async () => {
    const written = await put('s1', { sessionId: 'ses-a', state: stateOn('https://example.com') })
    expect(written.status).toBe(200)
    expect(sessionBrowserSchema.parse(dataOf(written.body)).state).toEqual(
      stateOn('https://example.com'),
    )

    const back = await get('s1', { sessionId: 'ses-a' })
    expect(back.status).toBe(200)
    const browser = sessionBrowserGetOutputSchema.parse(dataOf(back.body)).browser
    expect(browser?.state).toEqual(stateOn('https://example.com'))
    expect(typeof browser?.updatedAt).toBe('string')
  })

  it('answers the state and the timestamp it wrote', async () => {
    const written = await put('s1', { sessionId: 'ses-a', state: stateOn('https://example.com') })
    const browser = sessionBrowserSchema.parse(dataOf(written.body))
    expect(browser.state).toEqual(stateOn('https://example.com'))
    expect(Number.isNaN(Date.parse(browser.updatedAt))).toBe(false)
    const back = await get('s1', { sessionId: 'ses-a' })
    const stored = sessionBrowserGetOutputSchema.parse(dataOf(back.body)).browser
    expect(stored?.state).toEqual(browser.state)
    expect(stored?.updatedAt).toBe(browser.updatedAt)
  })

  it('keeps one row per session when the state is put twice', async () => {
    await put('s1', { sessionId: 'ses-a', state: stateOn('https://one.example') })
    await put('s1', { sessionId: 'ses-a', state: stateOn('https://two.example') })
    const rows = await db.orm.public.SessionBrowser.all()
    expect(rows).toHaveLength(1)
    const back = await get('s1', { sessionId: 'ses-a' })
    expect(
      sessionBrowserGetOutputSchema.parse(dataOf(back.body)).browser?.state.tabs[0]?.history[0],
    ).toBe('https://two.example')
  })

  it('answers a null browser when nothing is stored', async () => {
    const back = await get('s1', { sessionId: 'ses-a' })
    expect(back.status).toBe(200)
    expect(sessionBrowserGetOutputSchema.parse(dataOf(back.body)).browser).toBeNull()
  })

  it('answers a null browser for a malformed stored row', async () => {
    await db.orm.public.SessionBrowser.create({
      sessionId: 'ses-a',
      state: '{"tabs":[]}',
      updatedAt: new Date(),
    })
    const back = await get('s1', { sessionId: 'ses-a' })
    expect(back.status).toBe(200)
    expect(sessionBrowserGetOutputSchema.parse(dataOf(back.body)).browser).toBeNull()
  })

  it('rejects a state whose active id names no tab or whose index is out of range', async () => {
    const dangling = await put('s1', {
      sessionId: 'ses-a',
      state: { ...stateOn('https://example.com'), activeId: 'tab-9' },
    })
    expect(dangling.status).toBe(400)
    const outOfRange = await put('s1', {
      sessionId: 'ses-a',
      state: {
        ...stateOn('https://example.com'),
        tabs: [
          { id: 'tab-1', history: ['https://example.com'], index: 3, viewport: { kind: 'full' } },
        ],
      },
    })
    expect(outOfRange.status).toBe(400)
    expect(await db.orm.public.SessionBrowser.all()).toHaveLength(0)
  })

  it('accepts an empty tab list', async () => {
    const written = await put('s1', {
      sessionId: 'ses-a',
      state: { tabs: [], activeId: undefined, nextId: 1 },
    })
    expect(written.status).toBe(200)
    expect(sessionBrowserSchema.parse(dataOf(written.body)).state.tabs).toEqual([])
  })

  it('refuses a session the caller does not own', async () => {
    expect(
      (await put('s1', { sessionId: 'ses-b', state: stateOn('https://example.com') })).status,
    ).toBe(404)
    expect((await get('s1', { sessionId: 'ses-b' })).status).toBe(404)
  })

  it('rejects an anonymous caller', async () => {
    expect(
      (await put(undefined, { sessionId: 'ses-a', state: stateOn('https://example.com') })).status,
    ).toBe(401)
    expect((await get(undefined, { sessionId: 'ses-a' })).status).toBe(401)
  })

  it('keeps archived browser state readable', async () => {
    await put('s1', { sessionId: 'ses-a', state: stateOn('https://example.com') })
    await db.orm.public.Session.where({ id: 'ses-a' }).update({ archivedAt: new Date() })
    const back = await get('s1', { sessionId: 'ses-a' })
    expect(back.status).toBe(200)
    expect(sessionBrowserGetOutputSchema.parse(dataOf(back.body)).browser).not.toBeNull()
  })

  it('drops the browser row when its session is deleted', async () => {
    await put('s1', { sessionId: 'ses-a', state: stateOn('https://example.com') })
    await db.orm.public.Session.where({ id: 'ses-a' }).delete()
    expect(await db.orm.public.SessionBrowser.all()).toHaveLength(0)
  })
})
