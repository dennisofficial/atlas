import {
  ARCHIVE_STOP_PAYLOAD,
  ESubscriptionActor,
  ESubscriptionEnd,
  effortRungOf,
  INBOX_KIND_STOP,
  parseRef,
  type ModelChoice,
} from '@dltech/atlas-core'
import type { SessionModelAsk } from '@dltech/atlas-models'
import { ECredentialSource } from '@dltech/atlas-protocol'

import { EMPTY_VISIBILITY_TEXT } from './stored-event'
import { postIn } from './inbox-ops'
import { endSubscriptionsIn } from './subscription-endings'
import type { ControlSessionRow, ControlTx, SessionModelRow } from './port'

export const createSessionIn = async (params: {
  tx: ControlTx
  sessionId: string
  userId: string
  projectId: string | null
  title?: string | undefined
  mainThreadId: string
  model?: SessionModelAsk | undefined
  sandboxInstanceId?: string | null | undefined
  spawnedBySessionId?: string | undefined
  nested?: boolean | undefined
  podSessionId?: string | undefined
  routineId?: string | undefined
  at: string
}): Promise<SessionModelRow> => {
  const { tx, model, ...session } = params
  const { at } = session
  const resolved = await tx.resolveSessionModel({
    userId: params.userId,
    projectId: params.projectId,
    ask: model ?? {},
  })
  await tx.createSession({
    ...session,
    credentialSource: ECredentialSource.Platform,
    sandboxInstanceId: params.sandboxInstanceId ?? null,
    ...resolved,
  })
  await tx.createThread({
    threadId: params.mainThreadId,
    sessionId: params.sessionId,
    visibility: EMPTY_VISIBILITY_TEXT,
    at,
  })
  await tx.notifyWake(params.sessionId)
  await tx.announce({ sessionId: params.sessionId, threadId: params.mainThreadId, headSeq: 0 })
  return resolved
}

const currentChoiceOf = (row: ControlSessionRow): ModelChoice | undefined => {
  const ref = parseRef(row.modelRef)
  const effort = effortRungOf(row.modelEffort)
  if (ref === undefined || effort === undefined) return undefined
  return { ref, effort, fast: row.modelFast }
}

export const setSessionModelIn = async (params: {
  tx: ControlTx
  sessionId: string
  ask: SessionModelAsk
}): Promise<SessionModelRow> => {
  const { tx, sessionId } = params
  const session = await tx.lockSession(sessionId)
  if (session === undefined) throw new Error(`unknown session ${sessionId}`)
  const current = currentChoiceOf(session)
  const model = await tx.resolveSessionModel({
    userId: session.userId,
    projectId: session.projectId,
    ask: params.ask,
    ...(current === undefined ? {} : { current }),
  })
  await tx.setSessionModel({ sessionId, ...model })
  await tx.announce({ sessionId })
  return model
}

const archiveNestedDescendantsIn = async (params: {
  tx: ControlTx
  sessionId: string
  archivedAt: string
  at: string
}): Promise<string[]> => {
  const visited = new Set<string>([params.sessionId])
  const archived: string[] = []
  let level: string[] = [params.sessionId]
  while (level.length > 0) {
    const next: string[] = []
    for (const parentId of level) {
      for (const child of await params.tx.readNestedChildren({ sessionId: parentId })) {
        if (visited.has(child.sessionId)) continue
        visited.add(child.sessionId)
        next.push(child.sessionId)
        if (child.archivedAt !== null) continue
        await params.tx.setSessionArchived({
          sessionId: child.sessionId,
          archivedAt: params.archivedAt,
        })
        await params.tx.announce({ sessionId: child.sessionId })
        await requestArchiveStopIn({ tx: params.tx, sessionId: child.sessionId, at: params.at })
        archived.push(child.sessionId)
      }
    }
    level = next
  }
  return archived
}

const restoreNestedDescendantsIn = async (params: {
  tx: ControlTx
  sessionId: string
  archivedAt: string
}): Promise<string[]> => {
  const visited = new Set<string>([params.sessionId])
  const restored: string[] = []
  let level: string[] = [params.sessionId]
  while (level.length > 0) {
    const next: string[] = []
    for (const parentId of level) {
      for (const child of await params.tx.readNestedChildren({ sessionId: parentId })) {
        if (visited.has(child.sessionId)) continue
        visited.add(child.sessionId)
        next.push(child.sessionId)
        if (child.archivedAt !== params.archivedAt) continue
        await params.tx.setSessionArchived({ sessionId: child.sessionId, archivedAt: null })
        await params.tx.announce({ sessionId: child.sessionId })
        restored.push(child.sessionId)
      }
    }
    level = next
  }
  return restored
}

const endSubscriptionsOfSessionsIn = async (params: {
  tx: ControlTx
  sessionIds: readonly string[]
  at: string
}): Promise<number> => {
  const subscriptionIdByThread = new Map<string, string>()
  for (const sessionId of params.sessionIds) {
    for (const row of await params.tx.readSessionSubscriptionRows(sessionId)) {
      subscriptionIdByThread.set(row.subscriptionId, row.threadId)
    }
  }
  const rows = [...subscriptionIdByThread].map(([subscriptionId, threadId]) => ({
    subscriptionId,
    threadId,
  }))
  return endSubscriptionsIn({
    tx: params.tx,
    rows,
    by: ESubscriptionActor.Operator,
    reason: ESubscriptionEnd.Archived,
    at: params.at,
  })
}

const requestArchiveStopIn = async (params: {
  tx: ControlTx
  sessionId: string
  at: string
}): Promise<void> => {
  const lease = await params.tx.shareLease(params.sessionId)
  if (lease === undefined || (lease.holderHostId === null && !lease.wantsHolder)) return
  await postIn({
    tx: params.tx,
    sessionId: params.sessionId,
    kind: INBOX_KIND_STOP,
    payload: ARCHIVE_STOP_PAYLOAD,
    at: params.at,
  })
}

export const archiveIn = async (params: {
  tx: ControlTx
  sessionId: string
  archivedAt: string | null
  at: string
}): Promise<string[]> => {
  const { tx, sessionId, archivedAt } = params
  const restoring = archivedAt === null
  if (restoring) await tx.lockPodRetire(sessionId)
  const before = await tx.lockSession(sessionId)
  if (before === undefined) throw new Error(`unknown session ${sessionId}`)
  const previous = before.archivedAt
  const stamp = archivedAt === null ? null : (previous ?? archivedAt)
  if (
    !(await tx.setSessionArchived({ sessionId, archivedAt: stamp, podRetireLocked: restoring }))
  ) {
    throw new Error(`unknown session ${sessionId}`)
  }
  if (stamp !== null && previous === null)
    await requestArchiveStopIn({ tx, sessionId, at: params.at })
  await tx.announce({ sessionId })
  if (stamp === null) {
    if (previous === null) return []
    return restoreNestedDescendantsIn({ tx, sessionId, archivedAt: previous })
  }
  const descendants = await archiveNestedDescendantsIn({
    tx,
    sessionId,
    archivedAt: stamp,
    at: params.at,
  })
  await endSubscriptionsOfSessionsIn({ tx, sessionIds: [sessionId, ...descendants], at: params.at })
  return descendants
}

export const markReadIn = async (params: {
  tx: ControlTx
  sessionId: string
  seq: number
}): Promise<number> => {
  const { tx, sessionId, seq } = params
  const readSeq = await tx.setSessionReadSeq({ sessionId, seq })
  if (readSeq === undefined) throw new Error(`unknown session ${sessionId}`)
  await tx.announce({ sessionId })
  return readSeq
}

const sourceIsGone = async (params: {
  tx: ControlTx
  sessionId: string
  fromInboxId: number | null
}): Promise<boolean> => {
  if (params.fromInboxId === null) return false
  const entry = await params.tx.readInboxEntry({
    sessionId: params.sessionId,
    inboxId: params.fromInboxId,
  })
  return entry === undefined
}

export const titleUntitledIn = async (params: {
  tx: ControlTx
  sessionId: string
  title: string
  fromInboxId?: number | undefined
}): Promise<boolean> => {
  const { tx, sessionId, title } = params
  const fromInboxId = params.fromInboxId ?? null
  const session = await tx.lockSession(sessionId)
  if (session === undefined || session.title !== null) return false
  if (await sourceIsGone({ tx, sessionId, fromInboxId })) return false
  const titled = await tx.setSessionTitleIfUntitled({ sessionId, title, fromInboxId })
  if (titled) await tx.announce({ sessionId })
  return titled
}

export const SESSION_TITLE_MAX_LENGTH = 200

export const renameIn = async (params: {
  tx: ControlTx
  sessionId: string
  title: string
}): Promise<void> => {
  const { tx, sessionId } = params
  const title = params.title.trim()
  if (title.length === 0) throw new Error('A session needs a name')
  if (title.length > SESSION_TITLE_MAX_LENGTH) {
    throw new Error(`A session name is at most ${SESSION_TITLE_MAX_LENGTH} characters`)
  }
  if (!(await tx.setSessionTitle({ sessionId, title }))) {
    throw new Error(`unknown session ${sessionId}`)
  }
  await tx.announce({ sessionId })
}

export const recordPodDesiredIn = async (params: {
  tx: ControlTx
  sessionId: string
  vcpus: number
  memoryGb: number
  diskGb?: number | undefined
}): Promise<number> => {
  const { tx, sessionId } = params
  const session = await tx.lockSession(sessionId)
  if (session === undefined) throw new Error(`unknown session ${sessionId}`)
  const generation = session.podSizeGeneration + 1
  const diskGb = params.diskGb ?? (session.podResizeError === null ? undefined : null)
  await tx.setSessionPodDesired({
    sessionId,
    vcpus: params.vcpus,
    memoryGb: params.memoryGb,
    generation,
    ...(diskGb === undefined ? {} : { diskGb }),
  })
  await tx.announce({ sessionId })
  return generation
}

export const recordPodAppliedIn = async (params: {
  tx: ControlTx
  sessionId: string
  vcpus: number
  memoryGb: number
  generation: number
}): Promise<boolean> => {
  const { tx, ...applied } = params
  const changed = await tx.setSessionPodApplied(applied)
  if (changed) await tx.announce({ sessionId: params.sessionId })
  return changed
}

export const recordPodWaitingIn = async (params: {
  tx: ControlTx
  sessionId: string
  generation: number
  since: string | null
}): Promise<boolean> => {
  const changed = await params.tx.setSessionPodWaiting(params)
  if (changed) await params.tx.announce({ sessionId: params.sessionId })
  return changed
}

export const cancelPodWaitIn = async (params: {
  tx: ControlTx
  sessionId: string
}): Promise<boolean> => {
  const { tx, sessionId } = params
  const session = await tx.lockSession(sessionId)
  if (session === undefined) throw new Error(`unknown session ${sessionId}`)
  if (session.podWaitingSince === null) return false
  const generation = session.podSizeGeneration + 1
  const { podActualVcpus: vcpus, podActualMemoryGb: memoryGb } = session
  await tx.setSessionPodWaitCancelled({ sessionId, generation, vcpus, memoryGb })
  await tx.announce({ sessionId })
  return true
}

export const claimPodWaitIn = async (params: {
  tx: ControlTx
  sessionId: string
  generation: number
  since: string
}): Promise<boolean> => {
  const changed = await params.tx.takeSessionPodWait({
    sessionId: params.sessionId,
    generation: params.generation,
    since: params.since,
  })
  if (changed) await params.tx.announce({ sessionId: params.sessionId })
  return changed
}

export const recordPodDiskIn = async (params: {
  tx: ControlTx
  sessionId: string
  diskGb: number
}): Promise<boolean> => {
  const changed = await params.tx.setSessionPodDisk({
    sessionId: params.sessionId,
    diskGb: params.diskGb,
  })
  if (changed) await params.tx.announce({ sessionId: params.sessionId })
  return changed
}

export const recordPodFailedIn = async (params: {
  tx: ControlTx
  sessionId: string
  generation: number
  error: string
}): Promise<boolean> => {
  const { tx, ...failed } = params
  const changed = await tx.setSessionPodFailed(failed)
  if (changed) await tx.announce({ sessionId: params.sessionId })
  return changed
}
