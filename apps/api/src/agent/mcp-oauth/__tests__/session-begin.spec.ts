import { EReturnSurface } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'

import { MCP_SERVER_COLUMNS } from '../../../_lib/mcp-server-columns'
import { seedOwner, sealed } from '../../config/__tests__/config-reader.fixture'
import { McpOauthBeginService } from '../begin-service'
import type { McpOauthBeginArgs, McpOauthGateway } from '../types'
import { SERVER_URL, cipher, seedCloudServer } from './fixtures'

const testDb = useTestDatabase()

const START_URL = 'https://api.byatlas.io/return/start/fresh-state'

const gatewayOf = (calls: McpOauthBeginArgs[]): McpOauthGateway => ({
  begin: async (args) => {
    calls.push(args)
    return {
      ok: true,
      url: 'https://auth.example.com/authorize?state=1',
      startUrl: START_URL,
      expiresAt: 'x',
    }
  },
  refresh: async () => ({ ok: false, reason: 'unused' }),
})

const serviceOver = (args: { db: Db; calls?: McpOauthBeginArgs[] }) =>
  new McpOauthBeginService({ db: args.db, cipher, gateway: gatewayOf(args.calls ?? []) })

const requestOf = (over: { userId?: string; sessionId?: string; server?: string } = {}) => ({
  userId: over.userId ?? 'user-1',
  sessionId: over.sessionId ?? 's-1',
  server: over.server ?? 'posthog',
  surface: EReturnSurface.Ios,
})

const seeded = async (): Promise<Db> => {
  const { db } = testDb()
  await seedOwner(db)
  await seedCloudServer({ db, name: 'posthog' })
  return db
}

const grantServer = (args: { db: Db; id: string; refusal?: string; grantedUrl?: string }) =>
  args.db.orm.public.McpServer.where({ id: args.id }).updateAndCount({
    oauthStatus: 'active',
    oauthSealed: 'sealed-grant',
    oauthServerUrl: args.grantedUrl ?? SERVER_URL,
    ...(args.refusal === undefined ? {} : { oauthRefusal: args.refusal }),
  })

describe('McpOauthBeginService.beginForSession', () => {
  it('mints a fresh start link for the surface the card was tapped on', async () => {
    const db = await seeded()
    const calls: McpOauthBeginArgs[] = []

    const answer = await serviceOver({ db, calls }).beginForSession(requestOf())

    expect(answer).toEqual({ kind: 'redirect', url: `${START_URL}?surface=ios` })
    expect(calls[0]).toMatchObject({
      userId: 'user-1',
      name: 'posthog',
      url: SERVER_URL,
      returnTarget: { surface: 'ios', screen: { kind: 'session', id: 's-1' } },
    })
  })

  it('names the loopback port of a terminal in the start link', async () => {
    const db = await seeded()

    const answer = await serviceOver({ db }).beginForSession({
      ...requestOf(),
      surface: EReturnSurface.Tui,
      port: 53682,
    })

    expect(answer).toEqual({ kind: 'redirect', url: `${START_URL}?surface=tui&port=53682` })
  })

  it('returns the web surface to the session screen', async () => {
    const db = await seeded()
    const calls: McpOauthBeginArgs[] = []

    await serviceOver({ db, calls }).beginForSession({
      ...requestOf(),
      surface: EReturnSurface.Tui,
      port: 53682,
    })

    expect(calls[0]?.returnTarget).toEqual({
      surface: 'web',
      screen: { kind: 'session', id: 's-1' },
    })
  })

  it('answers connected when the server already holds a working grant', async () => {
    const db = await seeded()
    await grantServer({ db, id: 'srv-posthog' })
    const calls: McpOauthBeginArgs[] = []

    const answer = await serviceOver({ db, calls }).beginForSession(requestOf())

    expect(answer).toEqual({ kind: 'connected' })
    expect(calls).toEqual([])
  })

  it('signs in again when the provider refused the grant', async () => {
    const db = await seeded()
    await grantServer({ db, id: 'srv-posthog', refusal: 'the provider revoked it' })

    const answer = await serviceOver({ db }).beginForSession(requestOf())

    expect(answer.kind).toBe('redirect')
  })

  it('signs in again when the grant belongs to the server url it had before', async () => {
    const db = await seeded()
    await grantServer({ db, id: 'srv-posthog', grantedUrl: 'https://old.example.com/mcp' })

    const answer = await serviceOver({ db }).beginForSession(requestOf())

    expect(answer.kind).toBe('redirect')
  })

  it('refuses a session of another user', async () => {
    const db = await seeded()
    await db.orm.public.User.create({ id: 'user-2', name: 'v', email: 'v@test.local' })

    const answer = await serviceOver({ db }).beginForSession(requestOf({ userId: 'user-2' }))

    expect(answer.kind).toBe('unsupported')
  })

  it('refuses an unknown session', async () => {
    const db = await seeded()

    const answer = await serviceOver({ db }).beginForSession(requestOf({ sessionId: 'nope' }))

    expect(answer.kind).toBe('unsupported')
  })

  it('refuses a server the session does not have', async () => {
    const db = await seeded()

    const answer = await serviceOver({ db }).beginForSession(requestOf({ server: 'nope' }))

    expect(answer.kind).toBe('unsupported')
  })

  it('prefers the project server over the user server of the same name', async () => {
    const db = await seeded()
    await db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS).create({
      id: 'srv-project-posthog',
      name: 'posthog',
      sealedSpec: sealed({
        name: 'posthog',
        transport: { kind: 'http', url: 'https://project.example.com/mcp' },
      }),
      projectId: 'proj-1',
    })
    const calls: McpOauthBeginArgs[] = []

    await serviceOver({ db, calls }).beginForSession(requestOf())

    expect(calls[0]?.projectId).toBe('proj-1')
    expect(calls[0]?.url).toBe('https://project.example.com/mcp')
  })
})
