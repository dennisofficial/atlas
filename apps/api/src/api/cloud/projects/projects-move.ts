import type { Tx } from '@dltech/atlas-db'
import { PG_PROJECTS_CHANGED_CHANNEL, projectsChangedSchema } from '@dltech/atlas-protocol'

export const lockProjectOrder = async (args: { tx: Tx; userId: string }): Promise<void> => {
  const key = `project-order:${args.userId}`
  await args.tx.execute(
    args.tx.raw.sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`
      .affectedCount()
      .build(),
  )
}

export const notifyProjectsChanged = async (args: { tx: Tx; userId: string }): Promise<void> => {
  const payload = JSON.stringify(projectsChangedSchema.parse({ userId: args.userId }))
  await args.tx.execute(
    args.tx.raw.sql`SELECT pg_notify(${PG_PROJECTS_CHANGED_CHANNEL}, ${payload})`
      .affectedCount()
      .build(),
  )
}
