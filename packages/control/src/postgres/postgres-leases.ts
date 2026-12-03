import { isUniqueViolation, type Tx } from '@dltech/atlas-db'
import type { Lease } from '@dltech/atlas-core'

export const writeLeaseIn = async (params: {
  tx: Tx
  lease: Lease
  expectedEpoch: number
}): Promise<boolean> => {
  const { tx, lease } = params
  const existing = await tx.orm.public.Lease.first({ sessionId: lease.sessionId })
  const data = {
    epoch: lease.epoch,
    holderHostId: lease.holderHostId,
    wantsHolder: lease.wantsHolder,
    attempts: lease.attempts,
    retryAfter: lease.retryAfter === null ? null : new Date(lease.retryAfter),
    holdUntil: lease.holdUntil == null ? null : new Date(lease.holdUntil),
  }
  if (existing === null) {
    if (params.expectedEpoch !== 0) return false
    try {
      await tx.orm.public.Lease.create({ sessionId: lease.sessionId, ...data })
    } catch (error) {
      if (isUniqueViolation(error)) return false
      throw error
    }
    return true
  }
  const changed = await tx.orm.public.Lease.where({
    sessionId: lease.sessionId,
    epoch: params.expectedEpoch,
  }).updateAndCount(data)
  return changed === 1
}

export type LeaseSuccession = { lease: Lease; expectedEpoch: number }

export const writeLeasesIn = async (params: {
  tx: Tx
  successions: readonly LeaseSuccession[]
}): Promise<ReadonlySet<string>> => {
  if (params.successions.length === 0) return new Set()
  const rows = JSON.stringify(
    params.successions.map(({ lease, expectedEpoch }) => ({
      sessionId: lease.sessionId,
      expectedEpoch,
      epoch: lease.epoch,
      holderHostId: lease.holderHostId,
      wantsHolder: lease.wantsHolder,
      attempts: lease.attempts,
      retryAfter: lease.retryAfter,
      holdUntil: lease.holdUntil ?? null,
    })),
  )
  const written = await params.tx.query(
    params.tx.raw.sql`UPDATE "public"."Lease" l
      SET "epoch" = v."epoch", "holderHostId" = v."holderHostId", "wantsHolder" = v."wantsHolder",
        "attempts" = v."attempts", "retryAfter" = v."retryAfter", "holdUntil" = v."holdUntil"
      FROM jsonb_to_recordset(${rows}::jsonb) AS v("sessionId" text, "expectedEpoch" int,
        "epoch" int, "holderHostId" int, "wantsHolder" boolean, "attempts" int,
        "retryAfter" timestamptz, "holdUntil" timestamptz)
      WHERE l."sessionId" = v."sessionId" AND l."epoch" = v."expectedEpoch"
      RETURNING l."sessionId" AS "sessionId"`
      .returnsRow({ sessionId: 'pg/text@1' })
      .build(),
  )
  return new Set(written.map((row) => row.sessionId))
}
