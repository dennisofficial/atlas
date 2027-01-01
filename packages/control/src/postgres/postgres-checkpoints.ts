import { PENDING_INPUTS_FOLD } from '@dltech/atlas-core'
import { and, type Tx } from '@dltech/atlas-db'

import { checkpointsToDelete, STALE_CHECKPOINT_AGE_MS } from '../checkpoint-ops'
import type { CheckpointKey, CheckpointRow, CheckpointWrite, ThreadSummaryRow } from '../port'
import { packState, unpackState } from './packed-state'
import { iso } from './postgres-rows'

type CheckpointModelRow = {
  threadId: string
  atSeq: number
  headHash: string
  foldVersion: string
  digest: string
  state: string
  stateBytes: number
  eventsFolded: number
  pendingInputs: number
  owesEnding: boolean
  epoch: number
  createdAt: Date
}

const toCheckpointRow = async (row: CheckpointModelRow): Promise<CheckpointRow | undefined> => {
  const state = await unpackState(row.state)
  if (state === undefined) return undefined
  return {
    threadId: row.threadId,
    atSeq: row.atSeq,
    headHash: row.headHash,
    foldVersion: row.foldVersion,
    digest: row.digest,
    state,
    stateBytes: row.stateBytes,
    eventsFolded: row.eventsFolded,
    pendingInputs: row.pendingInputs,
    owesEnding: row.owesEnding,
    epoch: row.epoch,
    createdAt: iso(row.createdAt),
  }
}

export const readCheckpointRowIn = async (params: {
  tx: Tx
  key: CheckpointKey
}): Promise<CheckpointRow | undefined> => {
  const { key } = params
  const row = await params.tx.orm.public.ThreadCheckpoint.where((existing) =>
    and(
      existing.threadId.eq(key.threadId),
      existing.foldVersion.eq(key.foldVersion),
      existing.atSeq.eq(key.atSeq),
    ),
  ).first()
  return row === null || row === undefined ? undefined : toCheckpointRow(row)
}

export const upsertCheckpointIn = async (params: {
  tx: Tx
  row: CheckpointWrite
}): Promise<boolean> => {
  const { tx, row } = params
  const newer = await tx.orm.public.ThreadCheckpoint.where((existing) =>
    and(
      existing.threadId.eq(row.threadId),
      existing.foldVersion.eq(row.foldVersion),
      existing.atSeq.gt(row.atSeq),
    ),
  ).first()
  if (newer !== null) return false
  const fields = {
    headHash: row.headHash,
    foldVersion: row.foldVersion,
    digest: row.digest,
    state: await packState(row.state),
    stateBytes: row.stateBytes,
    eventsFolded: row.eventsFolded,
    pendingInputs: row.pendingInputs,
    owesEnding: row.owesEnding,
    epoch: row.epoch,
    createdAt: new Date(),
  }
  await tx.orm.public.ThreadCheckpoint.upsert({
    conflictOn: { threadId: row.threadId, foldVersion: row.foldVersion, atSeq: row.atSeq },
    create: { threadId: row.threadId, atSeq: row.atSeq, ...fields },
    update: fields,
  })
  return true
}

export const pruneCheckpointsIn = async (params: {
  tx: Tx
  threadId: string
  foldVersion: string
  keepNewest: number
  deepBefore: number
}): Promise<void> => {
  const { tx, threadId } = params
  const rows = await tx.orm.public.ThreadCheckpoint.select('atSeq', 'foldVersion')
    .where({ threadId })
    .all()
  const doomed = checkpointsToDelete({ ...params, rows })
  for (const row of doomed) {
    await tx.orm.public.ThreadCheckpoint.where({
      threadId,
      foldVersion: row.foldVersion,
      atSeq: row.atSeq,
    }).deleteAll()
  }
}

export const sweepStaleCheckpointsIn = async (params: {
  tx: Tx
  foldVersion: string
  limit: number
}): Promise<void> => {
  const cutoff = new Date(Date.now() - STALE_CHECKPOINT_AGE_MS).toISOString()
  await params.tx.execute(
    params.tx.raw.sql`DELETE FROM "public"."ThreadCheckpoint"
      WHERE ("threadId", "foldVersion", "atSeq") IN (
        SELECT "threadId", "foldVersion", "atSeq" FROM "public"."ThreadCheckpoint"
        WHERE "foldVersion" NOT IN (${params.foldVersion}, ${PENDING_INPUTS_FOLD})
          AND "createdAt" < ${cutoff}
        ORDER BY "createdAt" LIMIT ${params.limit}
      )`
      .affectedCount()
      .build(),
  )
}

export const readThreadSummariesIn = async (params: {
  tx: Tx
  threadIds: readonly string[]
  foldVersion: string
}): Promise<ThreadSummaryRow[]> => {
  const { tx } = params
  const rows = await tx.query(
    tx.raw.sql`SELECT t."id" AS "threadId", t."headSeq", t."headHash",
        c."atSeq" AS "checkpointAtSeq", c."headHash" AS "checkpointHeadHash",
        c."pendingInputs", c."owesEnding",
        i."atSeq" AS "inputsAtSeq", i."headHash" AS "inputsHeadHash",
        i."pendingInputs" AS "countedInputs"
      FROM "public"."Thread" t
      LEFT JOIN LATERAL (
        SELECT k."atSeq", k."headHash", k."pendingInputs", k."owesEnding"
        FROM "public"."ThreadCheckpoint" k
        WHERE k."threadId" = t."id" AND k."foldVersion" = ${params.foldVersion}
        ORDER BY k."atSeq" DESC LIMIT 1
      ) c ON true
      LEFT JOIN LATERAL (
        SELECT k."atSeq", k."headHash", k."pendingInputs"
        FROM "public"."ThreadCheckpoint" k
        WHERE k."threadId" = t."id" AND k."foldVersion" = ${PENDING_INPUTS_FOLD}
        ORDER BY k."atSeq" DESC LIMIT 1
      ) i ON true
      WHERE t."id" IN (SELECT jsonb_array_elements_text(${JSON.stringify(params.threadIds)}::jsonb))`
      .returnsRow({
        threadId: 'pg/text@1',
        headSeq: 'pg/int4@1',
        headHash: 'pg/text@1',
        checkpointAtSeq: { codecId: 'pg/int4@1', nullable: true },
        checkpointHeadHash: { codecId: 'pg/text@1', nullable: true },
        pendingInputs: { codecId: 'pg/int4@1', nullable: true },
        owesEnding: { codecId: 'pg/bool@1', nullable: true },
        inputsAtSeq: { codecId: 'pg/int4@1', nullable: true },
        inputsHeadHash: { codecId: 'pg/text@1', nullable: true },
        countedInputs: { codecId: 'pg/int4@1', nullable: true },
      })
      .build(),
  )
  return rows.map((row) => ({
    threadId: row.threadId,
    headSeq: row.headSeq,
    headHash: row.headHash,
    ...(row.checkpointAtSeq === null ||
    row.checkpointHeadHash === null ||
    row.pendingInputs === null ||
    row.owesEnding === null
      ? {}
      : {
          checkpoint: {
            atSeq: row.checkpointAtSeq,
            headHash: row.checkpointHeadHash,
            pendingInputs: row.pendingInputs,
            owesEnding: row.owesEnding,
          },
        }),
    ...(row.inputsAtSeq === null || row.inputsHeadHash === null || row.countedInputs === null
      ? {}
      : {
          inputs: {
            atSeq: row.inputsAtSeq,
            headHash: row.inputsHeadHash,
            pendingInputs: row.countedInputs,
          },
        }),
  }))
}

export const queuedThreadIdsIn = async (params: {
  tx: Tx
  sessionId: string
}): Promise<string[]> => {
  const { tx } = params
  const rows = await tx.query(
    tx.raw.sql`SELECT DISTINCT "threadId" FROM "public"."InboxEntry"
      WHERE "sessionId" = ${params.sessionId} AND "consumedSeq" IS NULL AND "threadId" IS NOT NULL
      ORDER BY "threadId"`
      .returnsRow({ threadId: 'pg/text@1' })
      .build(),
  )
  return rows.map((row) => row.threadId)
}
