import type { Tx } from '@dltech/atlas-db'

import type { ControlSessionRow } from '../port'
import { announceIn, notifyWakeIn } from './postgres-notify'
import { lockPodRetireOfSessionIn } from './postgres-pod-retire-lock'
import { toSessionRow } from './postgres-rows'

export const createSessionIn = async (params: {
  tx: Tx
  sessionId: string
  userId: string
  projectId: string | null
  title?: string | undefined
  mainThreadId: string
  modelRef: string
  modelEffort: string
  modelFast: boolean
  credentialSource: string
  sandboxInstanceId: string | null
  spawnedBySessionId?: string | undefined
  nested?: boolean | undefined
  podSessionId?: string | undefined
  routineId?: string | undefined
  at: string
}): Promise<void> => {
  await params.tx.orm.public.Session.create({
    id: params.sessionId,
    userId: params.userId,
    projectId: params.projectId,
    title: params.title ?? null,
    titledFromInboxId: null,
    mainThreadId: params.mainThreadId,
    nextInboxId: 1,
    createdAt: new Date(params.at),
    archivedAt: null,
    deletedAt: null,
    modelRef: params.modelRef,
    modelEffort: params.modelEffort,
    modelFast: params.modelFast,
    credentialSource: params.credentialSource,
    sandboxInstanceId: params.sandboxInstanceId,
    sandboxStatus: null,
    sandboxStatusAt: null,
    spawnedBySessionId: params.spawnedBySessionId ?? null,
    nested: params.nested ?? true,
    podSessionId: params.podSessionId ?? null,
    routineId: params.routineId ?? null,
  })
  await params.tx.orm.public.Lease.create({
    sessionId: params.sessionId,
    epoch: 0,
    holderHostId: null,
    wantsHolder: false,
    attempts: 0,
    retryAfter: null,
  })
}

export const readSessionIn = async (params: {
  tx: Tx
  sessionId: string
  lock: boolean
}): Promise<ControlSessionRow | undefined> => {
  const query = params.tx.orm.public.Session.where({ id: params.sessionId })
  const row = await (params.lock ? query.forNoKeyUpdate() : query).first()
  return row === null ? undefined : toSessionRow(row)
}

export const readNestedChildrenIn = async (params: {
  tx: Tx
  sessionId: string
}): Promise<ControlSessionRow[]> => {
  const rows = await params.tx.orm.public.Session.where({
    spawnedBySessionId: params.sessionId,
    nested: true,
  }).all()
  return rows.map(toSessionRow)
}

export const softDeleteArchivedSessionsIn = async (params: {
  tx: Tx
  cutoff: Date
  at: Date
}): Promise<number> => {
  const rows = await params.tx.query(
    params.tx.raw.sql`UPDATE "public"."Session" s
        SET "deletedAt" = ${params.at.toISOString()}::timestamptz
        WHERE s."archivedAt" < ${params.cutoff.toISOString()}::timestamptz
          AND s."deletedAt" IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM "public"."Session" peer
            WHERE COALESCE(peer."podSessionId", peer."id") = COALESCE(s."podSessionId", s."id")
              AND peer."archivedAt" IS NULL
          )
        RETURNING s."id"`
      .returnsRow({ id: 'pg/text@1' })
      .build(),
  )
  return rows.length
}

export const setSessionModelIn = async (params: {
  tx: Tx
  sessionId: string
  modelRef: string
  modelEffort: string
  modelFast: boolean
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
  }).updateAndCount({
    modelRef: params.modelRef,
    modelEffort: params.modelEffort,
    modelFast: params.modelFast,
  })
  return changed === 1
}

export const setSandboxInstanceIdIn = async (params: {
  tx: Tx
  sessionId: string
  sandboxInstanceId: string | null
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
  }).updateAndCount({ sandboxInstanceId: params.sandboxInstanceId })
  return changed === 1
}

export const setSandboxStatusIn = async (params: {
  tx: Tx
  sandboxInstanceId: string
  status: string
  reason?: string | undefined
  at: string
}): Promise<boolean> => {
  const rows = await params.tx.query(
    params.tx.raw.sql`UPDATE "public"."Session"
      SET "sandboxStatus" = ${params.status},
        "sandboxStatusReason" = NULLIF(${params.reason ?? ''}, ''),
        "sandboxStatusAt" = ${params.at}::timestamptz
      WHERE "sandboxInstanceId" = ${params.sandboxInstanceId}
        AND ("sandboxStatusAt" IS NULL OR "sandboxStatusAt" < ${params.at}::timestamptz)
      RETURNING "id"`
      .returnsRow({ id: 'pg/text@1' })
      .build(),
  )
  const sessionId = rows[0]?.id
  if (sessionId === undefined) return false
  await announceIn({ tx: params.tx, change: { sessionId } })
  return true
}

export const clearSandboxStatusReasonIn = async (params: {
  tx: Tx
  sessionId: string
}): Promise<boolean> => {
  const rows = await params.tx.query(
    params.tx.raw.sql`UPDATE "public"."Session"
      SET "sandboxStatusReason" = NULL
      WHERE "id" = ${params.sessionId}
        AND "sandboxStatusReason" IS NOT NULL
      RETURNING "id"`
      .returnsRow({ id: 'pg/text@1' })
      .build(),
  )
  if (rows.length === 0) return false
  await announceIn({ tx: params.tx, change: { sessionId: params.sessionId } })
  return true
}

export const setSessionPodWaitCancelledIn = async (params: {
  tx: Tx
  sessionId: string
  generation: number
  vcpus: number | null
  memoryGb: number | null
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
  }).updateAndCount({
    podDesiredVcpus: params.vcpus,
    podDesiredMemoryGb: params.memoryGb,
    podDesiredDiskGb: null,
    podSizeGeneration: params.generation,
    podAppliedGeneration: params.generation,
    podResizeError: null,
    podWaitingSince: null,
  })
  return changed === 1
}

const resetRetiredPodIn = async (params: { tx: Tx; sessionId: string }): Promise<void> => {
  await params.tx.query(
    params.tx.raw.sql`UPDATE "public"."Session" s
      SET "sandboxInstanceId" = NULL,
        "sandboxStatus" = NULL,
        "sandboxStatusAt" = NULL,
        "sandboxStatusReason" = NULL,
        "podParkedAt" = NULL,
        "podParkError" = NULL,
        "podRetiredAt" = NULL,
        "contextRestorePendingAt" = ${new Date().toISOString()}::timestamptz
      WHERE s."id" = ${params.sessionId}
        AND s."archivedAt" IS NOT NULL
        AND (
          s."podRetiredAt" IS NOT NULL
          OR s."sandboxInstanceId" IS NULL
          OR s."sandboxStatus" IN ('deleting', 'deleted')
        )
        AND NOT EXISTS (
          SELECT 1 FROM "public"."Session" peer
          WHERE COALESCE(peer."podSessionId", peer."id") = COALESCE(s."podSessionId", s."id")
            AND peer."id" <> s."id"
            AND peer."deletedAt" IS NULL
            AND (peer."archivedAt" IS NULL OR peer."sandboxInstanceId" IS NOT NULL)
        )
      RETURNING s."id"`
      .returnsRow({ id: 'pg/text@1' })
      .build(),
  )
}

export const setSessionArchivedIn = async (params: {
  tx: Tx
  sessionId: string
  archivedAt: string | null
  podRetireLocked?: boolean | undefined
}): Promise<boolean> => {
  if (params.archivedAt !== null) {
    const changed = await params.tx.orm.public.Session.where({
      id: params.sessionId,
    }).updateAndCount({ archivedAt: new Date(params.archivedAt) })
    return changed === 1
  }
  if (params.podRetireLocked !== true) {
    await lockPodRetireOfSessionIn({ tx: params.tx, sessionId: params.sessionId })
  }
  await resetRetiredPodIn({ tx: params.tx, sessionId: params.sessionId })
  const rows = await params.tx.query(
    params.tx.raw.sql`UPDATE "public"."Session"
      SET "archivedAt" = NULL,
        "deletedAt" = NULL,
        "podRetiredAt" = NULL
      WHERE "id" = ${params.sessionId}
      RETURNING "id"`
      .returnsRow({ id: 'pg/text@1' })
      .build(),
  )
  return rows.length === 1
}

export const setSessionTitleIfUntitledIn = async (params: {
  tx: Tx
  sessionId: string
  title: string
  fromInboxId: number | null
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    title: null,
  }).updateAndCount({
    title: params.title,
    titledFromInboxId: params.fromInboxId,
  })
  return changed === 1
}

export const setSessionTitleIn = async (params: {
  tx: Tx
  sessionId: string
  title: string
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
  }).updateAndCount({ title: params.title, titledFromInboxId: null })
  return changed === 1
}

export const clearTitleFromIn = async (params: {
  tx: Tx
  sessionId: string
  inboxId: number
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    titledFromInboxId: params.inboxId,
  }).updateAndCount({ title: null, titledFromInboxId: null })
  return changed === 1
}

export const setSessionReadSeqIn = async (params: {
  tx: Tx
  sessionId: string
  seq: number
}): Promise<number | undefined> => {
  const [row] = await params.tx.query(
    params.tx.raw.sql`UPDATE "public"."Session"
        SET "readSeq" = GREATEST(COALESCE("readSeq", -1), ${params.seq})
        WHERE "id" = ${params.sessionId} AND "deletedAt" IS NULL
        RETURNING "readSeq"`
      .returnsRow({ readSeq: 'pg/int4@1' })
      .build(),
  )
  return row?.readSeq
}

export const setSessionPodDesiredIn = async (params: {
  tx: Tx
  sessionId: string
  vcpus: number
  memoryGb: number
  diskGb?: number | null | undefined
  generation: number
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
  }).updateAndCount({
    podDesiredVcpus: params.vcpus,
    podDesiredMemoryGb: params.memoryGb,
    ...(params.diskGb === undefined ? {} : { podDesiredDiskGb: params.diskGb }),
    podSizeGeneration: params.generation,
    podResizeError: null,
    podWaitingSince: null,
  })
  return changed === 1
}

export const setSessionPodAppliedIn = async (params: {
  tx: Tx
  sessionId: string
  vcpus: number
  memoryGb: number
  generation: number
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    podSizeGeneration: params.generation,
  }).updateAndCount({
    podActualVcpus: params.vcpus,
    podActualMemoryGb: params.memoryGb,
    podAppliedGeneration: params.generation,
    podResizeError: null,
    podWaitingSince: null,
  })
  return changed === 1
}

export const setSessionPodDiskIn = async (params: {
  tx: Tx
  sessionId: string
  diskGb: number
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
  }).updateAndCount({ podDesiredDiskGb: params.diskGb })
  return changed === 1
}

export const setSessionPodFailedIn = async (params: {
  tx: Tx
  sessionId: string
  generation: number
  error: string
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    podSizeGeneration: params.generation,
  }).updateAndCount({ podResizeError: params.error, podWaitingSince: null })
  return changed === 1
}

export const setSessionPodWaitingIn = async (params: {
  tx: Tx
  sessionId: string
  generation: number
  since: string | null
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    podSizeGeneration: params.generation,
  }).updateAndCount({
    podWaitingSince: params.since === null ? null : new Date(params.since),
  })
  return changed === 1
}

export const takeSessionPodWaitIn = async (params: {
  tx: Tx
  sessionId: string
  generation: number
  since: string
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    podSizeGeneration: params.generation,
    podWaitingSince: new Date(params.since),
  }).updateAndCount({ podWaitingSince: null })
  return changed === 1
}

export const parkPodIn = async (params: {
  tx: Tx
  sessionId: string
  at: string
}): Promise<{ parkedAt: string }> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
  }).updateAndCount({ podParkedAt: new Date(params.at), podParkError: null })
  if (changed !== 1) throw new Error(`unknown session ${params.sessionId}`)
  await notifyWakeIn({ tx: params.tx, sessionId: params.sessionId })
  await announceIn({ tx: params.tx, change: { sessionId: params.sessionId } })
  return { parkedAt: params.at }
}

export const failPodParkIn = async (params: {
  tx: Tx
  sessionId: string
  parkedAt: string
  error: string
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Session.where({
    id: params.sessionId,
    podParkedAt: new Date(params.parkedAt),
  }).updateAndCount({ podParkError: params.error })
  if (changed !== 1) return false
  await announceIn({ tx: params.tx, change: { sessionId: params.sessionId } })
  return true
}

export const clearPodParkIn = async (params: { tx: Tx; sessionId: string }): Promise<boolean> => {
  const rows = await params.tx.query(
    params.tx.raw.sql`UPDATE "public"."Session"
      SET "podParkedAt" = NULL,
        "podParkError" = NULL
      WHERE "id" = ${params.sessionId}
        AND ("podParkedAt" IS NOT NULL OR "podParkError" IS NOT NULL)
      RETURNING "id"`
      .returnsRow({ id: 'pg/text@1' })
      .build(),
  )
  if (rows.length === 0) return false
  await announceIn({ tx: params.tx, change: { sessionId: params.sessionId } })
  return true
}
