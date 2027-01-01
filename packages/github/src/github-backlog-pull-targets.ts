import { randomUUID } from 'node:crypto'

import { CLOSED_BACKLOG_STATES } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'

export const LINKED_ITEM_TARGET_MS = 24 * 60 * 60_000
export const LINKED_ITEM_BATCH = 500

export async function renewBacklogPullTargets(args: { now?: Date } = {}): Promise<number> {
  const now = args.now ?? new Date()
  const liveUntil = new Date(now.getTime() + LINKED_ITEM_TARGET_MS).toISOString()
  const at = now.toISOString()
  const written = await db.execute(
    db.raw.sql`
      INSERT INTO "GithubTrackingTarget"
        ("id", "userId", "kind", "repoFullName", "branch", "prNumber", "liveUntil", "nextDueAt")
      SELECT ${randomUUID()} || '-' || row_number() OVER (), due.*, ${liveUntil}::timestamptz, ${at}::timestamptz
      FROM (
        SELECT DISTINCT project."ownerUserId", 'pull-request', item."prRepo", '', item."prNumber"
        FROM "BacklogItem" AS item
        JOIN "Project" AS project ON project."id" = item."projectId"
        LEFT JOIN "GithubTrackingTarget" AS held
          ON held."userId" = project."ownerUserId"
         AND held."kind" = 'pull-request'
         AND held."repoFullName" = item."prRepo"
         AND held."branch" = ''
         AND held."prNumber" = item."prNumber"
        WHERE item."prState" = 'open'
          AND item."state" <> ALL (ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(CLOSED_BACKLOG_STATES)}::jsonb)))
          AND (held."id" IS NULL OR held."liveUntil" <= ${at}::timestamptz)
        LIMIT ${LINKED_ITEM_BATCH}::int
      ) AS due
      ON CONFLICT ("userId", "kind", "repoFullName", "branch", "prNumber")
      DO UPDATE SET "liveUntil" = EXCLUDED."liveUntil", "nextDueAt" = EXCLUDED."nextDueAt"
      WHERE "GithubTrackingTarget"."liveUntil" <= ${at}::timestamptz
    `
      .affectedCount()
      .build(),
  )
  return written.affectedRows
}
