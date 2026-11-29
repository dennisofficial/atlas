import { db } from '@dltech/atlas-db'
import { Injectable } from '@nestjs/common'
import {
  DEFAULT_SKILL_USAGE_PERIOD,
  ESkillScope,
  ESkillUsagePeriod,
  type SkillUsage,
} from '@dltech/atlas-wire'

const DAY_MS = 24 * 60 * 60 * 1000
const WINDOW_DAYS: Record<ESkillUsagePeriod, number | null> = {
  [ESkillUsagePeriod.Week]: 7,
  [ESkillUsagePeriod.Month]: 30,
  [ESkillUsagePeriod.All]: null,
}

export const usageCutoffOf = ({
  period,
  now,
}: {
  period: ESkillUsagePeriod
  now: number
}): string => {
  const days = WINDOW_DAYS[period]
  return days === null ? '-infinity' : new Date(now - days * DAY_MS).toISOString()
}

export const usageStatement = (args: {
  userId: string
  projectId?: string
  groupId?: string
  period?: ESkillUsagePeriod
}) => {
  const cutoff = usageCutoffOf({
    period: args.period ?? DEFAULT_SKILL_USAGE_PERIOD,
    now: Date.now(),
  })
  if (args.groupId !== undefined) {
    return db.raw.sql`WITH loads AS (
      SELECT e."at" AS at, e."type" AS type, e."canonical"::jsonb AS body
        FROM "public"."Event" e
        JOIN "public"."Thread" t ON t."id" = e."threadId"
        JOIN "public"."Session" s ON s."id" = t."sessionId"
        WHERE s."userId" = ${args.userId} AND e."type" IN ('context-loaded', 'tool-called')
          AND e."at" > ${cutoff}::timestamptz
          AND s."projectId" IN (SELECT "id" FROM "Project" WHERE "groupId" = ${args.groupId})
          AND (strpos(e."canonical", '"skill"') > 0 OR strpos(e."canonical", chr(92) || 'u') > 0)
          AND pg_input_is_valid(e."canonical", 'jsonb')
    ) SELECT u.key AS key, count(*)::int AS "usedCount", max(u.at) AS "lastUsedAt" FROM (
      SELECT l.body ->> 'key' AS key, l.at AS at FROM loads l
        WHERE l.type = 'context-loaded' AND l.body ->> 'slot' = 'skill'
      UNION ALL
      SELECT l.body -> 'input' ->> 'name' AS key, l.at AS at FROM loads l
        WHERE l.type = 'tool-called' AND l.body ->> 'name' = 'skill'
    ) u GROUP BY u.key`
  }
  if (args.projectId === undefined) {
    return db.raw.sql`WITH loads AS (
      SELECT e."at" AS at, e."type" AS type, e."canonical"::jsonb AS body
        FROM "public"."Event" e
        JOIN "public"."Thread" t ON t."id" = e."threadId"
        JOIN "public"."Session" s ON s."id" = t."sessionId"
        WHERE s."userId" = ${args.userId} AND e."type" IN ('context-loaded', 'tool-called')
          AND e."at" > ${cutoff}::timestamptz
          AND (strpos(e."canonical", '"skill"') > 0 OR strpos(e."canonical", chr(92) || 'u') > 0)
          AND pg_input_is_valid(e."canonical", 'jsonb')
    ) SELECT u.key AS key, count(*)::int AS "usedCount", max(u.at) AS "lastUsedAt" FROM (
      SELECT l.body ->> 'key' AS key, l.at AS at FROM loads l
        WHERE l.type = 'context-loaded' AND l.body ->> 'slot' = 'skill'
      UNION ALL
      SELECT l.body -> 'input' ->> 'name' AS key, l.at AS at FROM loads l
        WHERE l.type = 'tool-called' AND l.body ->> 'name' = 'skill'
    ) u GROUP BY u.key`
  }
  return db.raw.sql`WITH loads AS (
    SELECT e."at" AS at, e."type" AS type, e."canonical"::jsonb AS body
      FROM "public"."Event" e
      JOIN "public"."Thread" t ON t."id" = e."threadId"
      JOIN "public"."Session" s ON s."id" = t."sessionId"
      WHERE s."userId" = ${args.userId} AND e."type" IN ('context-loaded', 'tool-called')
        AND e."at" > ${cutoff}::timestamptz AND s."projectId" = ${args.projectId}
        AND (strpos(e."canonical", '"skill"') > 0 OR strpos(e."canonical", chr(92) || 'u') > 0)
        AND pg_input_is_valid(e."canonical", 'jsonb')
  ) SELECT u.key AS key, count(*)::int AS "usedCount", max(u.at) AS "lastUsedAt" FROM (
    SELECT l.body ->> 'key' AS key, l.at AS at FROM loads l
      WHERE l.type = 'context-loaded' AND l.body ->> 'slot' = 'skill'
    UNION ALL
    SELECT l.body -> 'input' ->> 'name' AS key, l.at AS at FROM loads l
      WHERE l.type = 'tool-called' AND l.body ->> 'name' = 'skill'
  ) u GROUP BY u.key`
}

@Injectable()
export class SkillUsageService {
  async usageFor(args: {
    userId: string
    scope: ESkillScope
    projectId?: string | undefined
    groupId?: string | undefined
    period?: ESkillUsagePeriod | undefined
    skillNames: string[]
  }): Promise<Map<string, SkillUsage>> {
    const usage = new Map<string, SkillUsage>()
    if (args.skillNames.length === 0) return usage
    const statement = usageStatement({
      userId: args.userId,
      ...(args.period !== undefined ? { period: args.period } : {}),
      ...(args.scope === ESkillScope.Project && args.projectId !== undefined
        ? { projectId: args.projectId }
        : {}),
      ...(args.scope === ESkillScope.Group && args.groupId !== undefined
        ? { groupId: args.groupId }
        : {}),
    })
      .returnsRow({
        key: { codecId: 'pg/text@1', nullable: true },
        usedCount: 'pg/int4@1',
        lastUsedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
      })
      .build()
    const rows = await db.query(statement)
    for (const row of rows) {
      if (row.key === null) continue
      usage.set(row.key, {
        usedCount: row.usedCount,
        lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      })
    }
    return usage
  }
}
