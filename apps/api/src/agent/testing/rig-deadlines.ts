import type { Pool } from '@dltech/atlas-db'

export const endMcpTaskLeases = async (args: {
  pool: Pool
  sessionId: string
}): Promise<number[]> => {
  const ended = await args.pool.query<{ until: Date }>(
    `WITH held AS (SELECT * FROM "public"."McpTask" WHERE "sessionId" = $1 AND "leaseUntil" IS NOT NULL)
     UPDATE "public"."McpTask" task SET "leaseUntil" = now() - interval '1 second'
     FROM held WHERE task."id" = held."id" RETURNING held."leaseUntil" AS until`,
    [args.sessionId],
  )
  return ended.rows.map((row) => row.until.getTime() - Date.now())
}

export const endStartBackoff = async (args: { pool: Pool; sessionId: string }): Promise<number> => {
  const ended = await args.pool.query<{ until: Date | null }>(
    `WITH held AS (SELECT * FROM "public"."Lease" WHERE "sessionId" = $1)
     UPDATE "public"."Lease" lease SET "retryAfter" = now() - interval '1 second'
     FROM held WHERE lease."sessionId" = held."sessionId" RETURNING held."retryAfter" AS until`,
    [args.sessionId],
  )
  const until = ended.rows[0]?.until
  if (!until) throw new Error(`${args.sessionId} has no start backoff to end`)
  return until.getTime() - Date.now()
}
