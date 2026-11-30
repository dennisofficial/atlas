import type { Db } from '@dltech/atlas-db'
import type { EMcpIconOutcome } from '@dltech/atlas-plugin-mcp/core'

export type McpIconRow = {
  host: string
  outcome: string
  sourceRef: string | null
  lightFile: string | null
  darkFile: string | null
  resolvedAt: Date
}

export type IconOwner = { userId: string; projectId: string | null; groupId: string | null }

const COLUMNS = ['host', 'outcome', 'sourceRef', 'lightFile', 'darkFile', 'resolvedAt'] as const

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

  async write(args: {
    host: string
    outcome: EMcpIconOutcome
    sourceRef: string | null
    lightFile: string | null
    darkFile: string | null
    resolvedAt: Date
  }): Promise<void> {
    const { host, ...values } = args
    await this.db.orm.public.McpIcon.upsert({
      conflictOn: { host },
      create: { host, ...values },
      update: values,
    })
  }

  async markServers(args: { owner: IconOwner; name: string; host: string }): Promise<void> {
    const { owner, name, host } = args
    const { sql } = this.db.raw
    const statements = [
      sql`UPDATE "McpServer" SET "iconHost" = ${host}
        WHERE "userId" = ${owner.userId} AND "name" = ${name}
          AND "iconHost" IS DISTINCT FROM ${host}`,
      ...(owner.projectId === null
        ? []
        : [
            sql`UPDATE "McpServer" SET "iconHost" = ${host}
              WHERE "projectId" = ${owner.projectId} AND "name" = ${name}
                AND "iconHost" IS DISTINCT FROM ${host}`,
          ]),
      ...(owner.groupId === null
        ? []
        : [
            sql`UPDATE "McpServer" SET "iconHost" = ${host}
              WHERE "groupId" = ${owner.groupId} AND "name" = ${name}
                AND "iconHost" IS DISTINCT FROM ${host}`,
          ]),
    ]
    for (const statement of statements) await this.db.execute(statement.affectedCount().build())
  }
}
