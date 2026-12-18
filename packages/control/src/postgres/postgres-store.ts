import {
  claimEffectReceiptIn,
  completeEffectReceiptIn,
  readEffectReceiptIn,
  retryOnConnectionLoss,
  type Db,
  type Tx,
} from '@dltech/atlas-db'
import {
  GENESIS_HASH,
  jsonValueSchema,
  type InboxEntry,
  type JsonValue,
  type Lease,
  type ThreadId,
} from '@dltech/atlas-core'
import type { SessionChange } from '@dltech/atlas-protocol'

import {
  ControlStorePort,
  type AdvanceRoutineParams,
  type AppendCommit,
  type AppendOpening,
  type BlobRefWrite,
  type BlobRow,
  type BlobWrite,
  type ChangeBlobRow,
  type ChangeBlobWrite,
  type ChangedFileWrite,
  type ClaimedBatch,
  type ControlTx,
  type EffectReceiptClaim,
  type EffectReceiptKey,
  type InsertRoutineRunParams,
  type ListDueRoutinesParams,
  type ListRoutineRunsParams,
  type ListRoutinesParams,
  type ReadRoutineForUserParams,
  type RoutineRow,
  type RoutineRunRow,
  type ReadEventsParams,
  type StoredEvent,
  type ThreadRow,
  type ThreadWithClock,
  type ControlSessionRow,
  type SubscriptionDraft,
  type SubscriptionKey,
  type SubscriptionLease,
  type SubscriptionLeaseKey,
  type SubscriptionRow,
  type ReleasePullRequestTrackingParams,
  type TrackingTarget,
  type WrittenSubscriptionRow,
  type SessionDigestPage,
  type SessionBucketCountParams,
  type SessionBucketCounts,
  type SessionListParams,
  type PrHead,
  type PrRef,
  type ControlTerminalRow,
  type CreateTerminalParams,
  type EndTerminalParams,
  type TerminalEndedReason,
  type MarkReadFacts,
  type MarkReadViews,
  type SessionBranchRow,
  type SessionPullRequestRow,
  type CheckpointKey,
  type CheckpointWrite,
  type DigestViewRows,
  type SessionViewRow,
  type TrackedPullRequestRow,
  type WorktreeChangesRead,
  type WorktreeChangesSummary,
  type WorktreeChangesWrite,
} from '../port'
import type { ContextFileRow, ContextFileWrite } from '../context-files'
import {
  changeBlobHashesPresentIn,
  changeBlobsUnreferencedIn,
  changesUpdatedAtIn,
  deleteChangeBlobRowsIn,
  readChangeFileIn,
  readChangesIn,
  readChangesSummaryIn,
  upsertChangesIn,
} from './postgres-changes'
import {
  contextDigestsReferencedIn,
  contextFileIn,
  listContextFilesIn,
  lockContextDigestIn,
  removeContextFilesIn,
  upsertContextFilesIn,
} from './postgres-context-files'
import {
  consumeContextRestorePendingIn,
  markContextRestorePendingIn,
  readContextRestorePendingIn,
} from './postgres-context-restore'
import {
  blobHashesPresent,
  blobReferencedIn,
  insertBlobRefRows,
  insertBlobRows,
  readBlobRow,
} from './postgres-blobs'
import { commitAppendIn, openAppendIn } from './postgres-append'
import {
  pruneCheckpointsIn,
  queuedThreadIdsIn,
  readCheckpointHeadersIn,
  readCheckpointRowIn,
  readThreadSummariesIn,
  sweepStaleCheckpointsIn,
  upsertCheckpointIn,
} from './postgres-checkpoints'
import { writeLeaseIn } from './postgres-leases'
import { announceAllIn, announceIn, notifyWakeIn } from './postgres-notify'
import { lockPodRetireOfSessionIn } from './postgres-pod-retire-lock'
import { hostPresentIn, hostsPresentIn } from './postgres-presence'
import { ownedProjectsIn, projectOwnerIn } from './postgres-projects'
import { resolveSessionModelIn } from './postgres-session-model'
import { markReadFactsIn, sessionDigestsIn } from './postgres-digests'
import { readDigestViewsIn, readMarkReadViewsIn } from './postgres-digest-views'
import { sessionBucketCountsIn } from './postgres-session-buckets'
import { podPeersPlacedIn, podSessionsPlacedIn } from './postgres-peers'
import {
  clearPodParkIn,
  clearSandboxStatusReasonIn,
  clearTitleFromIn,
  createSessionIn,
  failPodParkIn,
  parkPodIn,
  readNestedChildrenIn,
  readSessionIn,
  setSandboxInstanceIdIn,
  setSandboxStatusIn,
  setSessionArchivedIn,
  setSessionModelIn,
  setSessionReadSeqIn,
  setSessionPodAppliedIn,
  setSessionPodDesiredIn,
  setSessionPodDiskIn,
  setSessionPodFailedIn,
  setSessionPodWaitCancelledIn,
  setSessionPodWaitingIn,
  setSessionTitleIfUntitledIn,
  setSessionTitleIn,
  takeSessionPodWaitIn,
} from './postgres-session-writes'
import { claimNeedingIn } from './postgres-claim-next'
import {
  allocateInboxIdIn,
  deleteInboxEntryIn,
  firstUnconsumedMessagesIn,
  insertInboxEntryIn,
  markInboxConsumedIn,
  readInboxEntriesIn,
  recentInboxEntriesIn,
  readInboxEntryIn,
} from './postgres-inbox'
import {
  insertSessionBranchesIn,
  insertSessionPullRequestsIn,
  readSessionViewIn,
  readSessionViewsIn,
  readTrackedPullRequestsIn,
  sessionsTrackingHeadIn,
  sessionsTrackingPullRequestIn,
  writeSessionViewIn,
} from './postgres-views'
import {
  advanceRoutineIn,
  deleteRoutineIn,
  dueRoutinesIn,
  insertRoutineIn,
  insertRoutineRunIn,
  lockRoutineIn,
  readRoutineIn,
  routineRunsIn,
  updateRoutineIn,
  userRoutineIn,
  userRoutinesIn,
} from './postgres-routines'
import {
  deleteSubscriptionLeaseIn,
  deleteSubscriptionRowIfEndedBeforeIn,
  deleteSubscriptionRowIn,
  findSubscriptionIn,
  insertSubscriptionRowIn,
  lockSubscriptionKeyIn,
  readSessionSubscriptionRowsIn,
  readSubscriptionIn,
  updateSubscriptionRowIn,
  upsertSubscriptionLeaseIn,
} from './postgres-subscriptions'
import { releasePullRequestTrackingIn, upsertTrackingTargetIn } from './postgres-tracking-targets'
import { toLease, toThreadRow } from './postgres-rows'
import {
  insertEventsIn,
  listSessionsIn,
  readEventCursorIn,
  readEventsByBytesIn,
  readEventsIn,
  readThreadWithClockIn,
  writeThreadHeadIn,
} from './postgres-threads'
import {
  createTerminalIn,
  deleteTerminalIn,
  endSessionTerminalsIn,
  endTerminalIn,
  listTerminalsIn,
  markTerminalOpenIn,
  readTerminalIn,
  renameTerminalIn,
} from './postgres-terminals'

const threadRowOf = (params: {
  threadId: string
  sessionId: string
  visibility: string
  at: string
}) => ({
  id: params.threadId,
  sessionId: params.sessionId,
  headSeq: 0,
  headHash: GENESIS_HASH,
  visibility: params.visibility,
  createdAt: new Date(params.at),
})

export class PostgresTx implements ControlTx {
  constructor(private readonly tx: Tx) {}

  async now(): Promise<string> {
    const [row] = await this.tx.query(
      this.tx.raw.sql`SELECT clock_timestamp() AS "at"`
        .returnsRow({ at: this.tx.sql.public.Session.columns.createdAt })
        .build(),
    )
    if (row === undefined) throw new Error('database returned no clock reading')
    return row.at.toISOString()
  }

  async useSnapshot(): Promise<void> {
    await this.tx.execute(
      this.tx.raw.sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`.affectedCount().build(),
    )
  }

  async resolveSessionModel(params: Parameters<ControlTx['resolveSessionModel']>[0]) {
    return resolveSessionModelIn({ tx: this.tx, ...params })
  }

  async createSession(params: Parameters<ControlTx['createSession']>[0]): Promise<void> {
    await createSessionIn({ tx: this.tx, ...params })
  }

  async setSessionModel(params: Parameters<ControlTx['setSessionModel']>[0]) {
    return setSessionModelIn({ tx: this.tx, ...params })
  }

  async setSandboxInstanceId(params: Parameters<ControlTx['setSandboxInstanceId']>[0]) {
    return setSandboxInstanceIdIn({ tx: this.tx, ...params })
  }

  async setSandboxStatus(params: Parameters<ControlTx['setSandboxStatus']>[0]) {
    return setSandboxStatusIn({ tx: this.tx, ...params })
  }

  async clearSandboxStatusReason(params: Parameters<ControlTx['clearSandboxStatusReason']>[0]) {
    return clearSandboxStatusReasonIn({ tx: this.tx, ...params })
  }

  async parkPod(params: Parameters<ControlTx['parkPod']>[0]) {
    return parkPodIn({ tx: this.tx, ...params })
  }

  async failPodPark(params: Parameters<ControlTx['failPodPark']>[0]) {
    return failPodParkIn({ tx: this.tx, ...params })
  }

  async clearPodPark(params: Parameters<ControlTx['clearPodPark']>[0]) {
    return clearPodParkIn({ tx: this.tx, ...params })
  }

  async readSession(params: { sessionId: string }): Promise<ControlSessionRow | undefined> {
    return readSessionIn({ tx: this.tx, sessionId: params.sessionId, lock: false })
  }

  async lockSession(sessionId: string): Promise<ControlSessionRow | undefined> {
    return readSessionIn({ tx: this.tx, sessionId, lock: true })
  }

  async lockPodRetire(sessionId: string): Promise<void> {
    await lockPodRetireOfSessionIn({ tx: this.tx, sessionId })
  }

  async setSessionPodDesired(params: Parameters<ControlTx['setSessionPodDesired']>[0]) {
    return setSessionPodDesiredIn({
      tx: this.tx,
      sessionId: params.sessionId,
      vcpus: params.vcpus,
      memoryGb: params.memoryGb,
      generation: params.generation,
      ...(params.diskGb === undefined ? {} : { diskGb: params.diskGb }),
    })
  }

  async setSessionPodApplied(params: Parameters<ControlTx['setSessionPodApplied']>[0]) {
    return setSessionPodAppliedIn({
      tx: this.tx,
      sessionId: params.sessionId,
      vcpus: params.vcpus,
      memoryGb: params.memoryGb,
      generation: params.generation,
    })
  }

  async setSessionPodDisk(params: Parameters<ControlTx['setSessionPodDisk']>[0]) {
    return setSessionPodDiskIn({
      tx: this.tx,
      sessionId: params.sessionId,
      diskGb: params.diskGb,
    })
  }

  async setSessionPodFailed(params: Parameters<ControlTx['setSessionPodFailed']>[0]) {
    return setSessionPodFailedIn({
      tx: this.tx,
      sessionId: params.sessionId,
      generation: params.generation,
      error: params.error,
    })
  }

  async setSessionPodWaiting(params: Parameters<ControlTx['setSessionPodWaiting']>[0]) {
    return setSessionPodWaitingIn({
      tx: this.tx,
      sessionId: params.sessionId,
      generation: params.generation,
      since: params.since,
    })
  }

  async takeSessionPodWait(params: Parameters<ControlTx['takeSessionPodWait']>[0]) {
    return takeSessionPodWaitIn({
      tx: this.tx,
      sessionId: params.sessionId,
      generation: params.generation,
      since: params.since,
    })
  }

  async setSessionPodWaitCancelled(params: Parameters<ControlTx['setSessionPodWaitCancelled']>[0]) {
    return setSessionPodWaitCancelledIn({
      tx: this.tx,
      sessionId: params.sessionId,
      generation: params.generation,
      vcpus: params.vcpus,
      memoryGb: params.memoryGb,
    })
  }

  async readNestedChildren(params: { sessionId: string }): Promise<ControlSessionRow[]> {
    return readNestedChildrenIn({ tx: this.tx, sessionId: params.sessionId })
  }

  async readOwnedProjects(params: { userId: string }) {
    return ownedProjectsIn({ tx: this.tx, ...params })
  }

  async readProjectOwner(params: { projectId: string }) {
    return projectOwnerIn({ tx: this.tx, ...params })
  }

  async setSessionArchived(params: Parameters<ControlTx['setSessionArchived']>[0]) {
    return setSessionArchivedIn({ tx: this.tx, ...params })
  }

  async setSessionReadSeq(params: { sessionId: string; seq: number }) {
    return setSessionReadSeqIn({ tx: this.tx, ...params })
  }

  async setSessionTitleIfUntitled(params: {
    sessionId: string
    title: string
    fromInboxId: number | null
  }) {
    return setSessionTitleIfUntitledIn({ tx: this.tx, ...params })
  }

  async setSessionTitle(params: { sessionId: string; title: string }) {
    return setSessionTitleIn({ tx: this.tx, ...params })
  }

  async clearTitleFrom(params: { sessionId: string; inboxId: number }) {
    return clearTitleFromIn({ tx: this.tx, ...params })
  }

  async listSessions(params: {
    userId: string
    projectId?: string | undefined
    limit: number
  }): Promise<ControlSessionRow[]> {
    return listSessionsIn({ tx: this.tx, ...params })
  }

  async listSessionDigests(params: SessionListParams): Promise<SessionDigestPage> {
    const read = await sessionDigestsIn({ tx: this.tx, ...params })
    return { rows: read.rows, now: read.now ?? (await this.now()) }
  }

  async readMarkReadFacts(sessionId: string): Promise<MarkReadFacts | undefined> {
    return markReadFactsIn({ tx: this.tx, sessionId })
  }

  async readMarkReadViews(sessionId: string): Promise<MarkReadViews | undefined> {
    return readMarkReadViewsIn({ tx: this.tx, sessionId })
  }

  async countSessionBuckets(params: SessionBucketCountParams): Promise<SessionBucketCounts> {
    return sessionBucketCountsIn({ tx: this.tx, ...params })
  }

  async podSessionsPlaced(params: { podSessionId: string }) {
    return podSessionsPlacedIn({ tx: this.tx, ...params })
  }

  async podPeersPlaced(params: {
    podSessionId: string
    excludeSessionId: string
  }): Promise<number> {
    return podPeersPlacedIn({ tx: this.tx, ...params })
  }

  async createThread(params: {
    threadId: string
    sessionId: string
    visibility: string
    at: string
  }): Promise<void> {
    await this.tx.orm.public.Thread.create(threadRowOf(params))
  }

  async ensureThread(params: {
    threadId: string
    sessionId: string
    visibility: string
    at: string
  }): Promise<void> {
    await this.tx.orm.public.Thread.createAndCount([threadRowOf(params)], { onConflict: 'skip' })
  }

  async openAppend(threadId: string): Promise<AppendOpening | undefined> {
    return openAppendIn({ tx: this.tx, threadId })
  }

  async commitAppend(params: AppendCommit): Promise<boolean> {
    return commitAppendIn({ tx: this.tx, ...params })
  }

  async lockThread(threadId: string): Promise<ThreadRow | undefined> {
    const row = await this.tx.orm.public.Thread.where({ id: threadId }).forNoKeyUpdate().first()
    return row === null ? undefined : toThreadRow(row)
  }

  async readThread(threadId: string): Promise<ThreadRow | undefined> {
    const row = await this.tx.orm.public.Thread.first({ id: threadId })
    return row === null ? undefined : toThreadRow(row)
  }

  async readThreadWithClock(threadId: string): Promise<ThreadWithClock | undefined> {
    return readThreadWithClockIn({ tx: this.tx, threadId })
  }

  async readThreads(threadIds: readonly string[]): Promise<ThreadRow[]> {
    if (threadIds.length === 0) return []
    const rows = await this.tx.orm.public.Thread.where((thread) =>
      thread.id.in([...threadIds]),
    ).all()
    return rows.map(toThreadRow)
  }

  async writeThreadHead(params: Parameters<ControlTx['writeThreadHead']>[0]): Promise<boolean> {
    return writeThreadHeadIn({ tx: this.tx, ...params })
  }

  async insertEvents(rows: readonly StoredEvent[]): Promise<void> {
    await insertEventsIn({ tx: this.tx, rows })
  }

  async insertBlobs(rows: readonly BlobWrite[]): Promise<void> {
    await insertBlobRows(this.tx, rows)
  }

  async insertBlobRefs(rows: readonly BlobRefWrite[]): Promise<void> {
    await insertBlobRefRows(this.tx, rows)
  }

  async readBlob(params: { hash: string }): Promise<BlobRow | undefined> {
    return readBlobRow(this.tx, params.hash)
  }

  async blobsExist(hashes: readonly string[]): Promise<ReadonlySet<string>> {
    return blobHashesPresent(this.tx, hashes)
  }

  async blobReferencedBy(params: { sessionId: string; hash: string }): Promise<boolean> {
    return blobReferencedIn(this.tx, params)
  }

  async changeBlobsPresent(hashes: readonly string[]): Promise<ReadonlySet<string>> {
    return changeBlobHashesPresentIn(this.tx, hashes)
  }

  async upsertChanges(params: {
    sessionId: string
    write: WorktreeChangesWrite
    blobs: readonly ChangeBlobWrite[]
  }): Promise<void> {
    await upsertChangesIn({ tx: this.tx, ...params })
  }

  async readChanges(params: { sessionId: string }): Promise<WorktreeChangesRead[]> {
    return readChangesIn({ tx: this.tx, ...params })
  }

  async readChangesSummary(params: { sessionId: string }): Promise<WorktreeChangesSummary[]> {
    return readChangesSummaryIn({ tx: this.tx, ...params })
  }

  async readChangeFile(params: {
    sessionId: string
    checkoutId: string
    path: string
  }): Promise<ChangedFileWrite | undefined> {
    return readChangeFileIn({ tx: this.tx, ...params })
  }

  async changesUpdatedAt(params: { sessionId: string }): Promise<number | null> {
    return changesUpdatedAtIn({ tx: this.tx, ...params })
  }

  async changeBlobsUnreferenced(params: {
    olderThanMs: number
    limit: number
  }): Promise<readonly ChangeBlobRow[]> {
    return changeBlobsUnreferencedIn({ tx: this.tx, ...params })
  }

  async deleteChangeBlobs(params: { hashes: readonly string[] }): Promise<void> {
    await deleteChangeBlobRowsIn({ tx: this.tx, ...params })
  }

  async upsertContextFiles(params: {
    sessionId: string
    files: readonly ContextFileWrite[]
  }): Promise<void> {
    await upsertContextFilesIn({ tx: this.tx, ...params })
  }

  async removeContextFiles(params: { sessionId: string; paths: readonly string[] }): Promise<void> {
    await removeContextFilesIn({ tx: this.tx, ...params })
  }

  async listContextFiles(params: { sessionId: string }): Promise<readonly ContextFileRow[]> {
    return listContextFilesIn({ tx: this.tx, ...params })
  }

  async markContextRestorePending(params: { sessionId: string; at: string }): Promise<boolean> {
    return markContextRestorePendingIn({ tx: this.tx, ...params })
  }

  async readContextRestorePending(params: { sessionId: string }): Promise<string | undefined> {
    return readContextRestorePendingIn({ tx: this.tx, ...params })
  }

  async consumeContextRestorePending(params: {
    sessionId: string
    pendingAt: string
  }): Promise<boolean> {
    return consumeContextRestorePendingIn({ tx: this.tx, ...params })
  }

  async contextFileOf(params: { sessionId: string; path: string }): Promise<ContextFileRow | null> {
    return contextFileIn({ tx: this.tx, ...params })
  }

  async contextDigestsReferenced(params: {
    digests: readonly string[]
  }): Promise<ReadonlySet<string>> {
    return contextDigestsReferencedIn({ tx: this.tx, ...params })
  }

  async lockContextDigest(params: { digest: string }): Promise<void> {
    await lockContextDigestIn({ tx: this.tx, ...params })
  }

  async readEventCursor(params: { threadId: string; seq: number }) {
    return readEventCursorIn({ tx: this.tx, ...params })
  }

  async readEventsByBytes(params: ReadEventsParams & { maxBytes: number }) {
    return readEventsByBytesIn({ tx: this.tx, ...params })
  }

  async readEvents(params: ReadEventsParams): Promise<StoredEvent[]> {
    return readEventsIn({ tx: this.tx, ...params })
  }

  async readLease(sessionId: string): Promise<Lease | undefined> {
    const row = await this.tx.orm.public.Lease.first({ sessionId })
    return row === null ? undefined : toLease(row)
  }

  async readLeases(sessionIds: readonly string[]): Promise<Lease[]> {
    if (sessionIds.length === 0) return []
    const rows = await this.tx.orm.public.Lease.where((lease) =>
      lease.sessionId.in([...sessionIds]),
    ).all()
    return rows.map(toLease)
  }

  async leasesHeldBy(params: { hostId: number; limit: number }): Promise<Lease[]> {
    const rows = await this.tx.orm.public.Lease.where({ holderHostId: params.hostId })
      .orderBy((l) => l.sessionId.asc())
      .limit(params.limit)
      .all()
    return rows.map(toLease)
  }

  async lockLease(sessionId: string): Promise<Lease | undefined> {
    const row = await this.tx.orm.public.Lease.where({ sessionId }).forNoKeyUpdate().first()
    return row === null ? undefined : toLease(row)
  }

  async shareLease(sessionId: string): Promise<Lease | undefined> {
    const row = await this.tx.orm.public.Lease.where({ sessionId }).forShare().first()
    return row === null ? undefined : toLease(row)
  }

  async claimNeeding(params: {
    hostId: number
    now: string
    limit: number
  }): Promise<ClaimedBatch> {
    return claimNeedingIn({ tx: this.tx, ...params })
  }

  async writeLease(params: { lease: Lease; expectedEpoch: number }): Promise<boolean> {
    return writeLeaseIn({ tx: this.tx, ...params })
  }

  async allocateInboxId(sessionId: string): Promise<number> {
    return allocateInboxIdIn({ tx: this.tx, sessionId })
  }

  async insertInboxEntry(entry: InboxEntry): Promise<void> {
    await insertInboxEntryIn({ tx: this.tx, entry })
  }

  async readInboxEntry(params: { sessionId: string; inboxId: number }) {
    return readInboxEntryIn({ tx: this.tx, ...params })
  }

  async markInboxConsumed(params: {
    sessionId: string
    inboxId: number
    seq: number
  }): Promise<boolean> {
    return markInboxConsumedIn({ tx: this.tx, ...params })
  }

  async deleteInboxEntry(params: { sessionId: string; inboxId: number }): Promise<boolean> {
    return deleteInboxEntryIn({ tx: this.tx, ...params })
  }

  async firstUnconsumedMessages(params: { sessionIds: readonly string[] }) {
    return firstUnconsumedMessagesIn({ tx: this.tx, ...params })
  }

  async recentInboxEntries(params: {
    sessionId: string
    limit: number
    forThread: ThreadId | null
  }) {
    return recentInboxEntriesIn({ tx: this.tx, ...params })
  }

  async readInboxEntries(params: {
    sessionId: string
    afterId: number
    limit: number
    excludeKind?: string | undefined
    forThread: ThreadId | null
  }) {
    return readInboxEntriesIn({ tx: this.tx, ...params })
  }

  async notifyWake(sessionId: string): Promise<void> {
    await notifyWakeIn({ tx: this.tx, sessionId })
  }

  async announce(change: SessionChange): Promise<void> {
    await announceIn({ tx: this.tx, change })
  }

  async announceAll(changes: readonly SessionChange[]): Promise<void> {
    await announceAllIn({ tx: this.tx, changes })
  }

  async readSessionView(sessionId: string): Promise<SessionViewRow | undefined> {
    return readSessionViewIn({ tx: this.tx, sessionId })
  }

  async readSessionViews(sessionIds: readonly string[]): Promise<SessionViewRow[]> {
    return readSessionViewsIn({ tx: this.tx, sessionIds })
  }

  async readDigestViews(params: {
    sessionIds: readonly string[]
    threadIds: readonly string[]
  }): Promise<DigestViewRows> {
    return readDigestViewsIn({ tx: this.tx, ...params })
  }

  async writeSessionView(row: SessionViewRow): Promise<void> {
    await writeSessionViewIn({ tx: this.tx, row })
  }

  async readCheckpointHeaders(params: Parameters<ControlTx['readCheckpointHeaders']>[0]) {
    return readCheckpointHeadersIn({ tx: this.tx, ...params })
  }

  async readCheckpointRow(key: CheckpointKey) {
    return readCheckpointRowIn({ tx: this.tx, key })
  }

  async upsertCheckpoint(row: CheckpointWrite): Promise<boolean> {
    return upsertCheckpointIn({ tx: this.tx, row })
  }

  async pruneCheckpoints(params: Parameters<ControlTx['pruneCheckpoints']>[0]): Promise<void> {
    await pruneCheckpointsIn({ tx: this.tx, ...params })
  }

  async sweepStaleCheckpoints(
    params: Parameters<ControlTx['sweepStaleCheckpoints']>[0],
  ): Promise<void> {
    await sweepStaleCheckpointsIn({ tx: this.tx, ...params })
  }

  async readThreadSummaries(params: Parameters<ControlTx['readThreadSummaries']>[0]) {
    return readThreadSummariesIn({ tx: this.tx, ...params })
  }

  async queuedThreadIds(params: { sessionId: string }): Promise<string[]> {
    return queuedThreadIdsIn({ tx: this.tx, ...params })
  }

  async insertSessionBranches(rows: readonly SessionBranchRow[]): Promise<void> {
    await insertSessionBranchesIn({ tx: this.tx, rows })
  }

  async insertSessionPullRequests(rows: readonly SessionPullRequestRow[]): Promise<void> {
    await insertSessionPullRequestsIn({ tx: this.tx, rows })
  }

  async sessionsTrackingHead(head: PrHead): Promise<string[]> {
    return sessionsTrackingHeadIn({ tx: this.tx, ...head })
  }

  async sessionsTrackingPullRequest(pullRequest: PrRef): Promise<string[]> {
    return sessionsTrackingPullRequestIn({ tx: this.tx, ...pullRequest })
  }

  async readTrackedPullRequests(sessionIds: readonly string[]): Promise<TrackedPullRequestRow[]> {
    return readTrackedPullRequestsIn({ tx: this.tx, sessionIds })
  }

  async upsertSubscriptionLease(params: SubscriptionLease & { expiresAt: string }) {
    await upsertSubscriptionLeaseIn({ tx: this.tx, ...params })
  }

  async deleteSubscriptionLease(params: SubscriptionLeaseKey): Promise<boolean> {
    return deleteSubscriptionLeaseIn({ tx: this.tx, ...params })
  }

  async findSubscription(key: SubscriptionKey): Promise<SubscriptionRow | undefined> {
    return findSubscriptionIn({ tx: this.tx, key })
  }

  async readSubscription(subscriptionId: string): Promise<SubscriptionRow | undefined> {
    return readSubscriptionIn({ tx: this.tx, subscriptionId })
  }

  async readSessionSubscriptionRows(sessionId: string): Promise<SubscriptionRow[]> {
    return readSessionSubscriptionRowsIn({ tx: this.tx, sessionId })
  }

  async insertSubscriptionRow(row: SubscriptionDraft): Promise<WrittenSubscriptionRow> {
    return insertSubscriptionRowIn({ tx: this.tx, row })
  }

  async lockSubscriptionKey(key: SubscriptionKey): Promise<void> {
    await lockSubscriptionKeyIn({ tx: this.tx, key })
  }

  async updateSubscriptionRow(params: {
    subscriptionId: string
    repoFullName: string
    provider: string
    target: SubscriptionRow['target']
    label: string
    events: readonly string[]
    expiresAt: string | null
    deadline: string | null
  }): Promise<boolean> {
    return updateSubscriptionRowIn({ tx: this.tx, ...params })
  }

  async deleteSubscriptionRow(subscriptionId: string): Promise<boolean> {
    return deleteSubscriptionRowIn({ tx: this.tx, subscriptionId })
  }

  async deleteSubscriptionRowIfEndedBefore(params: {
    subscriptionId: string
    at: string
  }): Promise<boolean> {
    return deleteSubscriptionRowIfEndedBeforeIn({ tx: this.tx, ...params })
  }

  async upsertTrackingTarget(params: TrackingTarget): Promise<void> {
    await upsertTrackingTargetIn({ tx: this.tx, ...params })
  }

  async releasePullRequestTracking(params: ReleasePullRequestTrackingParams): Promise<void> {
    await releasePullRequestTrackingIn({ tx: this.tx, ...params })
  }

  async hostPresent(hostId: number): Promise<boolean> {
    return hostPresentIn({ tx: this.tx, hostId })
  }

  async hostsPresent(hostIds: readonly number[]): Promise<ReadonlySet<number>> {
    return hostsPresentIn({ tx: this.tx, hostIds })
  }

  async lockRoutine(routineId: string): Promise<RoutineRow | undefined> {
    return lockRoutineIn({ tx: this.tx, routineId })
  }

  async readRoutine(routineId: string): Promise<RoutineRow | undefined> {
    return readRoutineIn({ tx: this.tx, routineId })
  }

  async advanceRoutine(params: AdvanceRoutineParams): Promise<boolean> {
    return advanceRoutineIn({ tx: this.tx, ...params })
  }

  async insertRoutineRun(params: InsertRoutineRunParams): Promise<void> {
    await insertRoutineRunIn({ tx: this.tx, ...params })
  }

  async insertRoutine(row: RoutineRow): Promise<void> {
    await insertRoutineIn({ tx: this.tx, row })
  }

  async updateRoutine(row: RoutineRow): Promise<void> {
    await updateRoutineIn({ tx: this.tx, row })
  }

  async deleteRoutine(routineId: string): Promise<void> {
    await deleteRoutineIn({ tx: this.tx, routineId })
  }

  async claimEffectReceipt(params: EffectReceiptKey): Promise<EffectReceiptClaim> {
    const claim = await claimEffectReceiptIn({ tx: this.tx, ...params })
    if (claim.kind === 'claimed') return { kind: 'claimed' }
    return { kind: 'replayed', result: jsonValueSchema.parse(claim.result) }
  }

  async readEffectReceipt(params: EffectReceiptKey): Promise<JsonValue | undefined> {
    const result = await readEffectReceiptIn({ tx: this.tx, ...params })
    return result === null || result === undefined ? undefined : jsonValueSchema.parse(result)
  }

  async completeEffectReceipt(params: EffectReceiptKey & { result: JsonValue }): Promise<void> {
    await completeEffectReceiptIn({ tx: this.tx, ...params })
  }
}

export class PostgresControlStore extends ControlStorePort {
  constructor(private readonly db: Db) {
    super()
  }

  transact<T>(work: (tx: ControlTx) => Promise<T>): Promise<T> {
    return retryOnConnectionLoss(() => this.db.transaction((tx) => work(new PostgresTx(tx))))
  }

  listDueRoutines(params: ListDueRoutinesParams): Promise<RoutineRow[]> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => dueRoutinesIn({ tx, ...params })),
    )
  }

  listRoutines(params: ListRoutinesParams): Promise<RoutineRow[]> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => userRoutinesIn({ tx, ...params })),
    )
  }

  readRoutineForUser(params: ReadRoutineForUserParams): Promise<RoutineRow | undefined> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => userRoutineIn({ tx, ...params })),
    )
  }

  listRoutineRuns(params: ListRoutineRunsParams): Promise<RoutineRunRow[]> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => routineRunsIn({ tx, ...params })),
    )
  }

  listTerminals(params: { sessionId: string }): Promise<ControlTerminalRow[]> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => listTerminalsIn({ tx, ...params })),
    )
  }

  readTerminal(params: {
    sessionId: string
    terminalId: string
  }): Promise<ControlTerminalRow | undefined> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => readTerminalIn({ tx, ...params })),
    )
  }

  createTerminal(params: CreateTerminalParams): Promise<ControlTerminalRow | undefined> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => createTerminalIn({ tx, ...params })),
    )
  }

  renameTerminal(params: {
    sessionId: string
    terminalId: string
    name: string
  }): Promise<ControlTerminalRow | undefined> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => renameTerminalIn({ tx, ...params })),
    )
  }

  markTerminalOpen(params: { sessionId: string; terminalId: string }): Promise<void> {
    return retryOnConnectionLoss(() =>
      this.db.transaction(async (tx) => {
        await markTerminalOpenIn({ tx, ...params })
      }),
    )
  }

  endTerminal(params: EndTerminalParams): Promise<ControlTerminalRow | undefined> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => endTerminalIn({ tx, ...params })),
    )
  }

  endTerminals(params: { sessionId: string; reason: TerminalEndedReason }): Promise<number> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => endSessionTerminalsIn({ tx, ...params })),
    )
  }

  deleteTerminal(params: { sessionId: string; terminalId: string }): Promise<void> {
    return retryOnConnectionLoss(() =>
      this.db.transaction(async (tx) => {
        await deleteTerminalIn({ tx, ...params })
      }),
    )
  }
}

export const controlTxOf = (tx: Tx): ControlTx => new PostgresTx(tx)
