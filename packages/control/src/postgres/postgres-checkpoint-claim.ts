import type { Hash } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'

import type { CheckpointHeader, CheckpointRead, ReadCheckpointsParams } from '../port'
import { unpackState } from './packed-state'
import { iso } from './postgres-rows'

const nullable = <const Codec extends string>(codecId: Codec) =>
  ({ codecId, nullable: true }) as const

const CLAIM_ROW = {
  headSeq: 'pg/int4@1',
  headHash: 'pg/text@1',
  visibility: 'pg/text@1',
  atSeq: nullable('pg/int4@1'),
  checkpointHash: nullable('pg/text@1'),
  digest: nullable('pg/text@1'),
  stateBytes: nullable('pg/int4@1'),
  eventsFolded: nullable('pg/int4@1'),
  pendingInputs: nullable('pg/int4@1'),
  owesEnding: nullable('pg/bool@1'),
  epoch: nullable('pg/int4@1'),
  createdAt: nullable('pg/timestamptz-date@1'),
  state: nullable('pg/text@1'),
} as const

type ClaimRow = {
  atSeq: number | null
  checkpointHash: string | null
  digest: string | null
  stateBytes: number | null
  eventsFolded: number | null
  pendingInputs: number | null
  owesEnding: boolean | null
  epoch: number | null
  createdAt: Date | null
}

const headerOf = (args: {
  row: ClaimRow
  threadId: string
  foldVersion: string
}): CheckpointHeader | undefined => {
  const { row, threadId, foldVersion } = args
  if (
    row.atSeq === null ||
    row.checkpointHash === null ||
    row.digest === null ||
    row.stateBytes === null ||
    row.eventsFolded === null ||
    row.pendingInputs === null ||
    row.owesEnding === null ||
    row.epoch === null ||
    row.createdAt === null
  ) {
    return undefined
  }
  return {
    threadId,
    foldVersion,
    atSeq: row.atSeq,
    headHash: row.checkpointHash,
    digest: row.digest,
    stateBytes: row.stateBytes,
    eventsFolded: row.eventsFolded,
    pendingInputs: row.pendingInputs,
    owesEnding: row.owesEnding,
    epoch: row.epoch,
    createdAt: iso(row.createdAt),
  }
}

export const readCheckpointsIn = async (
  params: ReadCheckpointsParams & { db: Db },
): Promise<CheckpointRead | undefined> => {
  const { db, threadId, foldVersion } = params
  const rows = await db.query(
    db.raw.sql`WITH kept AS (
        SELECT "atSeq", "headHash", "digest", "stateBytes", "eventsFolded", "pendingInputs",
          "owesEnding", "epoch", "createdAt"
        FROM "public"."ThreadCheckpoint"
        WHERE "threadId" = ${threadId} AND "foldVersion" = ${foldVersion}
        ORDER BY "atSeq" DESC LIMIT ${params.limit}
      ), usable AS (
        SELECT k.*, row_number() OVER (ORDER BY k."atSeq" DESC) AS "rank"
        FROM kept k
        JOIN "public"."Event" e
          ON e."threadId" = ${threadId} AND e."seq" = k."atSeq" AND e."hash" = k."headHash"
      )
      SELECT t."headSeq", t."headHash", t."visibility", u."atSeq", u."headHash" AS "checkpointHash",
        u."digest", u."stateBytes", u."eventsFolded", u."pendingInputs", u."owesEnding", u."epoch",
        u."createdAt",
        CASE WHEN u."rank" = 1 THEN (
          SELECT s."state" FROM "public"."ThreadCheckpoint" s
          WHERE s."threadId" = ${threadId} AND s."foldVersion" = ${foldVersion}
            AND s."atSeq" = u."atSeq"
        ) END AS "state"
      FROM "public"."Thread" t
      LEFT JOIN usable u ON true
      WHERE t."id" = ${threadId}
      ORDER BY u."atSeq" DESC`
      .returnsRow(CLAIM_ROW)
      .build(),
  )
  const [first] = rows
  if (first === undefined) return undefined
  const headers = rows.flatMap((row) => headerOf({ row, threadId, foldVersion }) ?? [])
  const [newest] = headers
  const state = first.state === null ? undefined : await unpackState(first.state)
  return {
    head: { seq: first.headSeq, hash: first.headHash as Hash },
    visibility: first.visibility,
    rows: headers,
    ...(newest === undefined || state === undefined ? {} : { newest: { ...newest, state } }),
  }
}
