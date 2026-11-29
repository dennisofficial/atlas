import { db } from '@dltech/atlas-db'
import { Injectable } from '@nestjs/common'
import { EMcpServerSource } from '@dltech/atlas-wire'
import { EGrantRowStatus, McpOauthStore } from './mcp-oauth.types'
import type { AttemptFence, ServerGrantRow } from './mcp-oauth.types'

const CLEARED_ATTEMPT = {
  oauthRefreshAttempt: null,
  oauthRefreshStartedAt: null,
} as const

const fenceWhere = (fence: AttemptFence) => ({
  id: fence.id,
  oauthGeneration: fence.generation,
  oauthRefreshAttempt: fence.attemptId,
})

const SERVER_COLUMNS = [
  'id',
  'userId',
  'projectId',
  'groupId',
  'name',
  'source',
  'sealedSpec',
  'oauthServerUrl',
  'oauthSealed',
  'oauthStatus',
  'oauthGeneration',
  'oauthRefreshAttempt',
  'oauthRefreshStartedAt',
  'oauthUpdatedAt',
] as const

const toServerGrantRow = <
  R extends { source: string; oauthStatus: string | null } & Omit<
    ServerGrantRow,
    'source' | 'oauthStatus'
  >,
>(
  row: R,
): ServerGrantRow => ({
  ...row,
  source: EMcpServerSource.Cloud,
  oauthStatus:
    row.oauthStatus === EGrantRowStatus.Active
      ? EGrantRowStatus.Active
      : row.oauthStatus === EGrantRowStatus.Expired
        ? EGrantRowStatus.Expired
        : null,
})

const scopeOf = (args: {
  userId?: string | undefined
  groupId?: string | undefined
  projectId?: string | undefined
}): { userId: string } | { groupId: string } | { projectId: string } => {
  if (args.projectId !== undefined) return { projectId: args.projectId }
  if (args.groupId !== undefined) return { groupId: args.groupId }
  return { userId: args.userId ?? '' }
}

@Injectable()
export class PrismaMcpOauthStore implements McpOauthStore {
  async findServer(args: { id: string }): Promise<ServerGrantRow | null> {
    const row = await db.orm.public.McpServer.select(...SERVER_COLUMNS).first({
      id: args.id,
      source: EMcpServerSource.Cloud,
    })
    return row === null ? null : toServerGrantRow(row)
  }

  async listServers(args: {
    userId?: string | undefined
    groupId?: string | undefined
    projectId?: string | undefined
  }): Promise<ServerGrantRow[]> {
    const rows = await db.orm.public.McpServer.select(...SERVER_COLUMNS)
      .where({ ...scopeOf(args), source: EMcpServerSource.Cloud })
      .orderBy((row) => row.name.asc())
      .all()
    return rows.map((row) => toServerGrantRow(row))
  }

  async findByName(args: {
    userId?: string | undefined
    groupId?: string | undefined
    projectId?: string | undefined
    name: string
  }): Promise<ServerGrantRow | null> {
    const row = await db.orm.public.McpServer.select(...SERVER_COLUMNS).first({
      ...scopeOf(args),
      source: EMcpServerSource.Cloud,
      name: args.name,
    })
    return row === null ? null : toServerGrantRow(row)
  }

  async projectOwner(args: { projectId: string }): Promise<string | null> {
    const row = await db.orm.public.Project.select('ownerUserId').first({ id: args.projectId })
    return row?.ownerUserId ?? null
  }

  async groupOwner(args: { groupId: string }): Promise<string | null> {
    const row = await db.orm.public.ProjectGroup.select('userId').first({ id: args.groupId })
    return row?.userId ?? null
  }

  async writeGrant(args: { id: string; serverUrl: string; sealed: string }): Promise<void> {
    const statement = db.raw.sql`UPDATE "McpServer"
      SET "oauthServerUrl" = ${args.serverUrl},
          "oauthSealed" = ${args.sealed},
          "oauthStatus" = ${EGrantRowStatus.Active},
          "oauthGeneration" = "oauthGeneration" + 1,
          "oauthRefreshAttempt" = NULL,
          "oauthRefreshStartedAt" = NULL,
          "oauthUpdatedAt" = now()
      WHERE "id" = ${args.id}`
      .affectedCount()
      .build()
    await db.execute(statement)
  }

  async claim(args: {
    id: string
    generation: number
    attemptId: string
    startedAt: Date
  }): Promise<boolean> {
    const statement = db.raw.sql`UPDATE "McpServer"
      SET "oauthRefreshAttempt" = ${args.attemptId}, "oauthRefreshStartedAt" = ${args.startedAt.toISOString()}::timestamptz
      WHERE "id" = ${args.id}
        AND "oauthGeneration" = ${args.generation}
        AND "oauthStatus" = ${EGrantRowStatus.Active}`
      .affectedCount()
      .build()
    const { affectedRows } = await db.execute(statement)
    return affectedRows === 1
  }

  async complete(args: AttemptFence & { sealed: string }): Promise<boolean> {
    const statement = db.raw.sql`UPDATE "McpServer"
      SET "oauthSealed" = ${args.sealed},
          "oauthGeneration" = "oauthGeneration" + 1,
          "oauthRefreshAttempt" = NULL,
          "oauthRefreshStartedAt" = NULL
      WHERE "id" = ${args.id}
        AND "oauthGeneration" = ${args.generation}
        AND "oauthRefreshAttempt" = ${args.attemptId}`
      .affectedCount()
      .build()
    const { affectedRows } = await db.execute(statement)
    return affectedRows === 1
  }

  async release(args: AttemptFence): Promise<boolean> {
    const statement = db.raw.sql`UPDATE "McpServer"
      SET "oauthRefreshAttempt" = NULL,
          "oauthRefreshStartedAt" = NULL
      WHERE "id" = ${args.id}
        AND "oauthGeneration" = ${args.generation}
        AND "oauthRefreshAttempt" = ${args.attemptId}`
      .affectedCount()
      .build()
    const { affectedRows } = await db.execute(statement)
    return affectedRows === 1
  }

  async reject(args: AttemptFence): Promise<boolean> {
    const count = await db.orm.public.McpServer.where(fenceWhere(args)).updateAndCount({
      oauthStatus: EGrantRowStatus.Expired,
      ...CLEARED_ATTEMPT,
    })
    return count === 1
  }

  async clearGrant(args: { id: string }): Promise<void> {
    await db.orm.public.McpServer.where({ id: args.id }).updateAndCount({
      oauthServerUrl: null,
      oauthSealed: null,
      oauthStatus: null,
      oauthRefreshAttempt: null,
      oauthRefreshStartedAt: null,
      oauthUpdatedAt: null,
    })
  }
}
