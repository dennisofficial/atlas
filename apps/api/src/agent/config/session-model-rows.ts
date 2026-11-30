import type { Db } from '@dltech/atlas-db'
import { z } from 'zod'

import type { AccountRow, ActiveAccountRow, SessionModelRow } from './model-config'
import { ELayer, layersOfRows, mergedSettingsOf } from './scoped-settings'

const accountSchema = z.array(
  z.object({
    id: z.string(),
    provider: z.string(),
    kind: z.string(),
    origin: z.string(),
    label: z.string(),
    status: z.string(),
    email: z.string().nullable(),
    subscription: z.string().nullable(),
    importedFrom: z.string().nullable(),
    sealedSecret: z.string(),
    createdAt: z.string().transform((value) => new Date(value)),
    updatedAt: z.string().transform((value) => new Date(value)),
  }),
)

const activeSchema = z.array(z.object({ provider: z.string(), accountId: z.string() }))

const settingSchema = z.array(z.object({ layer: z.number(), key: z.string(), value: z.string() }))

export type SessionModelRows = {
  userId: string
  projectId: string | null
  session: SessionModelRow
  accounts: readonly AccountRow[]
  activeAccounts: readonly ActiveAccountRow[]
  settings: ReadonlyMap<string, string>
}

export const sessionModelRowsOf = async (args: {
  db: Db
  sessionId: string
}): Promise<SessionModelRows | null> => {
  const [row] = await args.db.query(
    args.db.raw.sql`
      SELECT s."userId" AS "userId", s."projectId" AS "projectId", s."modelRef" AS "modelRef",
        s."modelEffort" AS "modelEffort", s."modelFast" AS "modelFast",
        (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'id', a."id", 'provider', a."provider", 'kind', a."kind", 'origin', a."origin",
            'label', a."label", 'status', a."status", 'email', a."email",
            'subscription', a."subscription", 'importedFrom', a."importedFrom",
            'sealedSecret', a."sealedSecret",
            'createdAt', to_char(a."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
            'updatedAt', to_char(a."updatedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
          ORDER BY a."createdAt", a."id"), '[]'::jsonb)::text
          FROM "AgentAccount" a WHERE a."userId" = s."userId") AS "accounts",
        (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'provider', x."provider", 'accountId', x."accountId")), '[]'::jsonb)::text
          FROM "ActiveAccount" x WHERE x."userId" = s."userId") AS "activeAccounts",
        (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'layer', r."layer", 'key', r."key", 'value', r."value")), '[]'::jsonb)::text
          FROM (
            SELECT ${ELayer.User}::int AS "layer", "key", "value" FROM "CloudSetting"
             WHERE "userId" = s."userId"
            UNION ALL
            SELECT ${ELayer.Group}::int AS "layer", "key", "value" FROM "GroupSetting"
             WHERE "groupId" = (SELECT "groupId" FROM "Project" WHERE "id" = s."projectId")
            UNION ALL
            SELECT ${ELayer.Project}::int AS "layer", "key", "value" FROM "ProjectSetting"
             WHERE "projectId" = s."projectId") r) AS "settings"
      FROM "Session" s WHERE s."id" = ${args.sessionId}`
      .returnsRow({
        userId: 'pg/text@1',
        projectId: { codecId: 'pg/text@1', nullable: true },
        modelRef: 'pg/text@1',
        modelEffort: 'pg/text@1',
        modelFast: 'pg/bool@1',
        accounts: 'pg/text@1',
        activeAccounts: 'pg/text@1',
        settings: 'pg/text@1',
      })
      .build(),
  )
  if (row === undefined) return null
  return {
    userId: row.userId,
    projectId: row.projectId,
    session: { ref: row.modelRef, effort: row.modelEffort, fast: row.modelFast },
    accounts: accountSchema.parse(JSON.parse(row.accounts)),
    activeAccounts: activeSchema.parse(JSON.parse(row.activeAccounts)),
    settings: mergedSettingsOf(layersOfRows(settingSchema.parse(JSON.parse(row.settings)))),
  }
}
