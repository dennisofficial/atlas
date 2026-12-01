import { EDefinitionOrigin } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'
import type { EMcpIconOutcome } from '@dltech/atlas-plugin-mcp/core'

export type McpIconRow = {
  host: string
  outcome: string
  sourceRef: string | null
  lightFile: string | null
  darkFile: string | null
  resolvedAt: Date
  lightEdge: boolean | null
  darkEdge: boolean | null
  themedAt: Date | null
}

export type McpIconWrite = {
  host: string
  outcome: EMcpIconOutcome
  sourceRef: string | null
  lightFile: string | null
  darkFile: string | null
  resolvedAt: Date
  lightEdge: boolean
  darkEdge: boolean
  themedAt: Date
}

export type McpIconTheming = {
  host: string
  lightFile: string | null
  darkFile: string | null
  lightEdge: boolean
  darkEdge: boolean
  themedAt: Date
}

export type IconOwner = { userId: string; projectId: string | null; groupId: string | null }

const COLUMNS = [
  'host',
  'outcome',
  'sourceRef',
  'lightFile',
  'darkFile',
  'resolvedAt',
  'lightEdge',
  'darkEdge',
  'themedAt',
] as const

export class McpIconRows {
  constructor(private readonly db: Db) {}

  async read(host: string): Promise<McpIconRow | undefined> {
    const rows = await this.db.orm.public.McpIcon.select(...COLUMNS)
      .where({ host })
      .all()
    return rows[0]
  }

  async readMany(hosts: readonly string[]): Promise<McpIconRow[]> {
    if (hosts.length === 0) return []
    return await this.db.orm.public.McpIcon.select(...COLUMNS)
      .where((row) => row.host.in([...hosts]))
      .all()
  }

  async write(args: McpIconWrite): Promise<void> {
    const { host, ...values } = args
    await this.db.orm.public.McpIcon.upsert({
      conflictOn: { host },
      create: { host, ...values },
      update: values,
    })
  }

  async writeTheming(args: McpIconTheming): Promise<void> {
    const { host, ...values } = args
    await this.db.orm.public.McpIcon.where({ host, themedAt: null }).update(values)
  }

  async markServer(args: {
    owner: IconOwner
    layer: EDefinitionOrigin | undefined
    name: string
    host: string
  }): Promise<void> {
    const { owner, name, host } = args
    const { sql } = this.db.raw
    const statement = (() => {
      if (args.layer === EDefinitionOrigin.User) {
        return sql`UPDATE "McpServer" SET "iconHost" = ${host}
          WHERE "userId" = ${owner.userId} AND "name" = ${name}
            AND "iconHost" IS DISTINCT FROM ${host}`
      }
      if (args.layer === EDefinitionOrigin.Project && owner.projectId !== null) {
        return sql`UPDATE "McpServer" SET "iconHost" = ${host}
          WHERE "projectId" = ${owner.projectId} AND "name" = ${name}
            AND "iconHost" IS DISTINCT FROM ${host}`
      }
      if (args.layer === EDefinitionOrigin.Group && owner.groupId !== null) {
        return sql`UPDATE "McpServer" SET "iconHost" = ${host}
          WHERE "groupId" = ${owner.groupId} AND "name" = ${name}
            AND "iconHost" IS DISTINCT FROM ${host}`
      }
      return undefined
    })()
    if (statement === undefined) return
    await this.db.execute(statement.affectedCount().build())
  }
}
