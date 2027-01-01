import type { EPublisher, ModelChoice } from '@dltech/atlas-core'
import type { SessionModelAsk } from '@dltech/atlas-models'

import type {
  ControlSessionRow,
  SessionBucketCountParams,
  SessionBucketCounts,
  SessionDigestRow,
  SessionListParams,
  SessionModelRow,
} from './session-rows'
import type { SessionViewRow, ThreadRow } from './thread-port'

export type PodPlacedSession = { sessionId: string; archivedAt: string | null }

export type SessionDigestPage = { rows: SessionDigestRow[]; now: string }

export type MarkReadFacts = {
  mainThreadId: string
  readSeq: number | null
  lastTurnSeq: number | null
}

export type MarkReadViews = {
  facts: MarkReadFacts
  thread: ThreadRow | undefined
  view: SessionViewRow | undefined
  live: boolean
  openLink: boolean
  queuedSince: string | null
}

export interface SessionTx {
  now(): Promise<string>
  useSnapshot(): Promise<void>
  resolveSessionModel(params: {
    userId: string
    projectId: string | null
    ask: SessionModelAsk
    current?: ModelChoice | undefined
  }): Promise<SessionModelRow>
  createSession(params: {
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
    publisher?: EPublisher | undefined
    at: string
  }): Promise<void>
  setSessionModel(params: { sessionId: string } & SessionModelRow): Promise<boolean>
  setSandboxInstanceId(params: {
    sessionId: string
    sandboxInstanceId: string | null
  }): Promise<boolean>
  setSandboxStatus(params: {
    sandboxInstanceId: string
    status: string
    reason?: string | undefined
    at: string
  }): Promise<boolean>
  clearSandboxStatusReason(params: { sessionId: string }): Promise<boolean>
  parkPod(params: { sessionId: string; at: string }): Promise<{ parkedAt: string }>
  failPodPark(params: { sessionId: string; parkedAt: string; error: string }): Promise<boolean>
  clearPodPark(params: { sessionId: string }): Promise<boolean>
  readSession(params: { sessionId: string }): Promise<ControlSessionRow | undefined>
  readNestedChildren(params: { sessionId: string }): Promise<ControlSessionRow[]>
  readOwnedProjects(params: { userId: string }): Promise<ReadonlyMap<string, string>>
  readProjectOwner(params: { projectId: string }): Promise<string | undefined>
  lockSession(sessionId: string): Promise<ControlSessionRow | undefined>
  lockPodRetire(sessionId: string): Promise<void>
  setSessionPodDesired(params: {
    sessionId: string
    vcpus: number
    memoryGb: number
    diskGb?: number | null | undefined
    generation: number
  }): Promise<boolean>
  setSessionPodApplied(params: {
    sessionId: string
    vcpus: number
    memoryGb: number
    generation: number
  }): Promise<boolean>
  setSessionPodDisk(params: { sessionId: string; diskGb: number }): Promise<boolean>
  setSessionPodFailed(params: {
    sessionId: string
    generation: number
    error: string
  }): Promise<boolean>
  setSessionPodWaiting(params: {
    sessionId: string
    generation: number
    since: string | null
  }): Promise<boolean>
  takeSessionPodWait(params: {
    sessionId: string
    generation: number
    since: string
  }): Promise<boolean>
  setSessionPodWaitCancelled(params: {
    sessionId: string
    generation: number
    vcpus: number | null
    memoryGb: number | null
  }): Promise<boolean>
  setSessionArchived(params: {
    sessionId: string
    archivedAt: string | null
    podRetireLocked?: boolean | undefined
  }): Promise<boolean>
  setSessionReadSeq(params: { sessionId: string; seq: number }): Promise<number | undefined>
  setSessionTitleIfUntitled(params: {
    sessionId: string
    title: string
    fromInboxId: number | null
  }): Promise<boolean>
  setSessionTitle(params: { sessionId: string; title: string }): Promise<boolean>
  clearTitleFrom(params: { sessionId: string; inboxId: number }): Promise<boolean>
  listSessions(params: {
    userId: string
    projectId?: string | undefined
    limit: number
  }): Promise<ControlSessionRow[]>
  listSessionDigests(params: SessionListParams): Promise<SessionDigestPage>
  readMarkReadFacts(sessionId: string): Promise<MarkReadFacts | undefined>
  readMarkReadViews(sessionId: string): Promise<MarkReadViews | undefined>
  countSessionBuckets(params: SessionBucketCountParams): Promise<SessionBucketCounts>
  podPeersPlaced(params: { podSessionId: string; excludeSessionId: string }): Promise<number>
  podSessionsPlaced(params: { podSessionId: string }): Promise<PodPlacedSession[]>
}
