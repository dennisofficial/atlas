import type { Tx } from '@dltech/atlas-db'

export const markContextRestorePendingIn = async (params: {
  tx: Tx
  sessionId: string
  at: string
}): Promise<boolean> => {
  const rows = await params.tx.query(
    params.tx.raw.sql`UPDATE "public"."Session"
      SET "contextRestorePendingAt" = ${params.at}::timestamptz
      WHERE "id" = ${params.sessionId}
      RETURNING "id"`
      .returnsRow({ id: 'pg/text@1' })
      .build(),
  )
  return rows.length === 1
}

export const readContextRestorePendingIn = async (params: {
  tx: Tx
  sessionId: string
}): Promise<string | undefined> => {
  const rows = await params.tx.query(
    params.tx.raw.sql`SELECT "contextRestorePendingAt" AS "pendingAt"
      FROM "public"."Session"
      WHERE "id" = ${params.sessionId}`
      .returnsRow({ pendingAt: { codecId: 'pg/timestamptz-date@1', nullable: true } })
      .build(),
  )
  const pendingAt = rows[0]?.pendingAt
  return pendingAt === null || pendingAt === undefined ? undefined : pendingAt.toISOString()
}

export const consumeContextRestorePendingIn = async (params: {
  tx: Tx
  sessionId: string
  pendingAt: string
}): Promise<boolean> => {
  const rows = await params.tx.query(
    params.tx.raw.sql`UPDATE "public"."Session"
      SET "contextRestorePendingAt" = NULL
      WHERE "id" = ${params.sessionId}
        AND "contextRestorePendingAt" = ${params.pendingAt}::timestamptz
      RETURNING "id"`
      .returnsRow({ id: 'pg/text@1' })
      .build(),
  )
  return rows.length === 1
}
