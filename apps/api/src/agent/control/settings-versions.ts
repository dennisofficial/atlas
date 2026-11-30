import { UnknownThreadError } from '@dltech/atlas-control'
import type { Db } from '@dltech/atlas-db'
import { ECloudSetting } from '@dltech/atlas-plugin-sdk'

const INSTRUCTIONS_TREE = 'instructions'

const INSTRUCTIONS_PATH = '.atlas/ATLAS.md'

const statementOf = (args: { db: Db; threadId: string }) =>
  args.db.raw.sql`
    WITH "owning" AS (
      SELECT "userId", "projectId"
        FROM (
          SELECT "userId", "projectId", 0 AS "rank"
            FROM "Session"
           WHERE "mainThreadId" = ${args.threadId}
          UNION ALL
          SELECT s."userId", s."projectId", 1 AS "rank"
            FROM "Thread" t
            JOIN "Session" s ON s."id" = t."sessionId"
           WHERE t."id" = ${args.threadId}
        ) AS "candidates"
       ORDER BY "rank"
       LIMIT 1)
    SELECT
      mcp."count" AS "mcpCount",
      mcp."touchedAt" AS "mcpTouchedAt",
      skill."count" AS "skillCount",
      skill."touchedAt" AS "skillTouchedAt",
      file."count" AS "instructionsCount",
      file."touchedAt" AS "instructionsTouchedAt",
      grp."count" AS "groupInstructionsCount",
      grp."touchedAt" AS "groupInstructionsTouchedAt",
      prj."count" AS "projectInstructionsCount",
      prj."touchedAt" AS "projectInstructionsTouchedAt",
      fmount."count" AS "filesCount",
      fmount."touchedAt" AS "filesTouchedAt",
      sign."count" AS "signingCount",
      sign."touchedAt" AS "signingTouchedAt"
    FROM "owning" o
    CROSS JOIN LATERAL
      (SELECT count(*)::int AS "count",
              max(GREATEST("updatedAt", COALESCE("oauthUpdatedAt", "updatedAt"))) AS "touchedAt"
         FROM "McpServer"
        WHERE ("userId" = o."userId"
          OR "projectId" = o."projectId"
          OR "groupId" = (SELECT "groupId" FROM "Project" WHERE "id" = o."projectId"))) mcp
    CROSS JOIN LATERAL
      (SELECT count(*)::int AS "count",
              max("updatedAt") AS "touchedAt"
         FROM "Skill"
        WHERE "userId" = o."userId"
          OR "projectId" = o."projectId"
          OR "groupId" = (SELECT "groupId" FROM "Project" WHERE "id" = o."projectId")) skill
    CROSS JOIN LATERAL
      (SELECT count(*)::int AS "count",
              max(GREATEST("updatedAt", COALESCE("tombstonedAt", "updatedAt"))) AS "touchedAt"
         FROM "UserFile"
        WHERE "userId" = o."userId"
          AND "tree" = ${INSTRUCTIONS_TREE}
          AND "path" = ${INSTRUCTIONS_PATH}) file
    CROSS JOIN LATERAL
      (SELECT count(*)::int AS "count",
              max("updatedAt") AS "touchedAt"
         FROM "GroupInstruction"
        WHERE "groupId" = (SELECT "groupId" FROM "Project" WHERE "id" = o."projectId")) grp
    CROSS JOIN LATERAL
      (SELECT count(*)::int AS "count",
              max("updatedAt") AS "touchedAt"
         FROM "ProjectInstruction"
        WHERE "projectId" = o."projectId") prj
    CROSS JOIN LATERAL
      (SELECT count(*)::int AS "count",
              max("updatedAt") AS "touchedAt"
         FROM (SELECT "updatedAt" FROM "UserFileMount" WHERE "userId" = o."userId"
               UNION ALL
               SELECT "updatedAt" FROM "ProjectFileMount" WHERE "projectId" = o."projectId"
               UNION ALL
               SELECT "updatedAt" FROM "GroupFileMount"
                WHERE "groupId" = (SELECT "groupId" FROM "Project" WHERE "id" = o."projectId")
              ) mounts) fmount
    CROSS JOIN LATERAL
      (SELECT count(*)::int AS "count",
              max("updatedAt") AS "touchedAt"
         FROM "SshSigningKey"
        WHERE "userId" = o."userId") sign`

const versionOf = (args: { count: number; touchedAt: Date | null }): string =>
  `${args.count}:${args.touchedAt?.getTime() ?? 0}`

const latestOf = (left: Date | null, right: Date | null): Date | null => {
  if (left === null) return right
  if (right === null) return left
  return left.getTime() >= right.getTime() ? left : right
}

export const settingsVersionsOf = async (args: {
  db: Db
  threadId: string
}): Promise<Readonly<Record<ECloudSetting, string>>> => {
  const statement = statementOf(args)
    .returnsRow({
      mcpCount: 'pg/int4@1',
      mcpTouchedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
      skillCount: 'pg/int4@1',
      skillTouchedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
      instructionsCount: 'pg/int4@1',
      instructionsTouchedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
      groupInstructionsCount: 'pg/int4@1',
      groupInstructionsTouchedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
      projectInstructionsCount: 'pg/int4@1',
      projectInstructionsTouchedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
      filesCount: 'pg/int4@1',
      filesTouchedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
      signingCount: 'pg/int4@1',
      signingTouchedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
    })
    .build()
  const [row] = await args.db.query(statement)
  if (row === undefined) throw new UnknownThreadError(args.threadId)
  return {
    [ECloudSetting.McpServers]: versionOf({ count: row.mcpCount, touchedAt: row.mcpTouchedAt }),
    [ECloudSetting.Skills]: versionOf({ count: row.skillCount, touchedAt: row.skillTouchedAt }),
    [ECloudSetting.PersonalInstructions]: versionOf({
      count: row.instructionsCount + row.groupInstructionsCount + row.projectInstructionsCount,
      touchedAt: latestOf(
        latestOf(row.instructionsTouchedAt, row.groupInstructionsTouchedAt),
        row.projectInstructionsTouchedAt,
      ),
    }),
    [ECloudSetting.Files]: versionOf({ count: row.filesCount, touchedAt: row.filesTouchedAt }),
    [ECloudSetting.Signing]: versionOf({
      count: row.signingCount,
      touchedAt: row.signingTouchedAt,
    }),
  }
}
