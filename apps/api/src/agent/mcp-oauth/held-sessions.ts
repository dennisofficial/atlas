import { EDefinitionOrigin } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'

import { sessionsReachedBy, type HeldSessionServer } from './reach'

const LAYERS: Readonly<Record<string, EDefinitionOrigin>> = {
  user: EDefinitionOrigin.User,
  group: EDefinitionOrigin.Group,
  project: EDefinitionOrigin.Project,
}

type Owner = { userId: string | null; projectId: string | null; groupId: string | null }

export const heldSessionsReachedBy = async (args: {
  db: Db
  server: { id: string; name: string } & Owner
}): Promise<string[]> => {
  const { server } = args
  const statement = args.db.raw.sql`
    SELECT s."id" AS "sessionId",
           m."id" AS "serverId",
           CASE WHEN m."projectId" IS NOT NULL THEN 'project'
                WHEN m."groupId" IS NOT NULL THEN 'group'
                ELSE 'user' END AS "layer"
      FROM "Lease" l
      JOIN "Session" s ON s."id" = l."sessionId"
      LEFT JOIN "Project" p ON p."id" = s."projectId"
      JOIN "McpServer" m
        ON m."name" = ${server.name}
       AND (m."userId" = s."userId"
         OR m."projectId" = s."projectId"
         OR m."groupId" = p."groupId")
     WHERE l."holderHostId" IS NOT NULL
       AND s."archivedAt" IS NULL
       AND s."deletedAt" IS NULL
       AND (s."userId" = ${server.userId ?? ''}
         OR s."projectId" = ${server.projectId ?? ''}
         OR p."groupId" = ${server.groupId ?? ''})`
    .returnsRow({ sessionId: 'pg/text@1', serverId: 'pg/text@1', layer: 'pg/text@1' })
    .build()
  const rows = await args.db.query(statement)
  const candidates = rows.flatMap((row): HeldSessionServer[] => {
    const layer = LAYERS[row.layer]
    return layer === undefined ? [] : [{ sessionId: row.sessionId, serverId: row.serverId, layer }]
  })
  return sessionsReachedBy({ serverId: server.id, candidates })
}
