import { EDefinitionOrigin } from '@dltech/atlas-core'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { FakeMediaStore } from '@dltech/atlas-media/testing'
import { beforeEach } from 'bun:test'

import { MCP_SERVER_COLUMNS } from '../../../_lib/mcp-server-columns'
import { ContextDevClient } from '../context-dev'
import { McpIconService } from '../mcp-icon-service'
import { fakeFetchOf, publicResolver, type Route } from './icon-fixtures'

export const OWNER = { userId: 'icon-user', projectId: null, groupId: null }

export const API = 'https://api.example.test'

export const CONTEXT_DEV = 'https://api.context.dev/v1/brand/retrieve'

export const DAY_MS = 24 * 60 * 60 * 1000

export const brandBody = (logos: unknown[]) => Response.json({ brand: { logos } })

export const logo = (url: string, mode = 'light') => ({
  url,
  type: 'icon',
  mode,
  resolution: { aspect_ratio: 1 },
})

export const request = (extra: Record<string, unknown> = {}) => ({
  name: 'linear',
  owner: OWNER,
  layer: EDefinitionOrigin.User,
  url: 'https://mcp.linear.app/sse',
  ...extra,
})

export const useIconRig = () => {
  const database = useTestDatabase()
  let clock = new Date('2026-11-30T00:00:00Z')
  let media = new FakeMediaStore()
  let pending: Promise<unknown>[] = []

  beforeEach(async () => {
    clock = new Date('2026-11-30T00:00:00Z')
    media = new FakeMediaStore()
    pending = []
    await seedUser({ db: database().db, id: OWNER.userId })
    await database()
      .db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS)
      .create({
        id: 'srv-linear',
        name: 'linear',
        sealedSpec: 'sealed',
        userId: OWNER.userId,
      })
  })

  const serviceOf = (args: {
    routes: Record<string, Route>
    apiKey?: string | undefined
    resolveHost?: (host: string) => Promise<string[]>
  }) => {
    const fake = fakeFetchOf(args.routes)
    const service = new McpIconService({
      db: database().db,
      media,
      fetch: fake.fetch,
      brand: new ContextDevClient({ apiKey: args.apiKey, fetch: fake.fetch }),
      publicUrl: API,
      background: { keepAlive: (work) => pending.push(work) },
      now: () => clock,
      resolveHost: args.resolveHost ?? publicResolver,
    })
    return { service, calls: fake.calls }
  }

  const rowOf = (host: string) => database().db.orm.public.McpIcon.first({ host })

  const advance = (ms: number) => {
    clock = new Date(clock.getTime() + ms)
  }

  return { database, media: () => media, pending: () => pending, serviceOf, rowOf, advance }
}
