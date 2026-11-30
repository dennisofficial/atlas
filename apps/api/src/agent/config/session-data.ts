import { createDb, createPool, type Db } from '@dltech/atlas-db'

import { databaseUrlWithTls } from './database-url'
import type { AgentHostEnv } from './env'

const QUERY_TIMEOUT_MS = 10_000

const OWNER_CACHE_LIMIT = 500

export type SessionOwner = { userId: string; projectId: string | null; groupId: string | null }

export type DatabaseSource = { db: Db } | { env: Pick<AgentHostEnv, 'databaseUrl'> }

export const lazyDbOf = (source: DatabaseSource): (() => Db) => {
  if ('db' in source) return () => source.db
  let opened: Db | undefined
  return () => {
    opened ??= createDb(
      createPool(databaseUrlWithTls(source.env.databaseUrl), { queryTimeoutMs: QUERY_TIMEOUT_MS }),
    )
    return opened
  }
}

export type SessionData = {
  db(): Db
  owner(sessionId: string): Promise<SessionOwner | null>
}

const groupOf = async (args: { db: Db; projectId: string }): Promise<string | null> => {
  const project = await args.db.orm.public.Project.first({ id: args.projectId })
  return project?.groupId ?? null
}

const ownerOf = async (args: { db: Db; sessionId: string }): Promise<SessionOwner | null> => {
  const session = await args.db.orm.public.Session.first({ id: args.sessionId })
  if (session === null || session === undefined) return null
  const groupId =
    session.projectId === null ? null : await groupOf({ db: args.db, projectId: session.projectId })
  return { userId: session.userId, projectId: session.projectId, groupId }
}

export const sessionDataOf = (source: DatabaseSource): SessionData => {
  const db = lazyDbOf(source)
  const owners = new Map<string, Promise<SessionOwner | null>>()

  const owner = async (sessionId: string): Promise<SessionOwner | null> => {
    const cached = owners.get(sessionId)
    if (cached !== undefined) return await cached
    const read = ownerOf({ db: db(), sessionId })
    owners.set(sessionId, read)
    if (owners.size > OWNER_CACHE_LIMIT) {
      const oldest = owners.keys().next()
      if (!oldest.done && oldest.value !== sessionId) owners.delete(oldest.value)
    }
    try {
      return await read
    } catch (failure) {
      owners.delete(sessionId)
      throw failure
    }
  }

  return { db, owner }
}
