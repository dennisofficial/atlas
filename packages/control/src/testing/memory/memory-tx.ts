import { queuedSinceOfInbox } from '@dltech/atlas-core'
import type { InboxEntry, JsonValue, Lease, ThreadId } from '@dltech/atlas-core'
import { ESessionChangeDomain, type SessionChange } from '@dltech/atlas-protocol'

import type { ContextFileRow, ContextFileWrite } from '../../context-files'

import {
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
  type DigestViewRows,
  type EffectReceiptClaim,
  type EffectReceiptKey,
  type SubscriptionDraft,
  type SubscriptionKey,
  type SubscriptionLease,
  type SubscriptionLeaseKey,
  type ReleasePullRequestTrackingParams,
  type SubscriptionRow,
  type WrittenSubscriptionRow,
  type TrackingTarget,
  type ReadEventsParams,
  type StoredEvent,
  type ThreadRow,
  type ThreadWithClock,
  type ControlSessionRow,
  type SessionDigestPage,
  type SessionBucketCountParams,
  type MarkReadFacts,
  type MarkReadViews,
  type SessionBucketCounts,
  type InsertRoutineRunParams,
  type RoutineRow,
  type SessionListParams,
  type WorktreeChangesRead,
  type WorktreeChangesSummary,
  type WorktreeChangesWrite,
} from '../../port'
import {
  allocateInboxIdIn,
  deleteInboxEntryIn,
  firstUnconsumedMessagesIn,
  insertInboxEntryIn,
  markInboxConsumedIn,
  readInboxEntriesIn,
  readInboxEntryIn,
  recentInboxEntriesIn,
} from './memory-inbox'
import {
  advanceRoutineIn,
  deleteRoutineIn,
  insertRoutineIn,
  insertRoutineRunIn,
  lockRoutineIn,
  readRoutineIn,
  updateRoutineIn,
} from './memory-routines'
import {
  claimEffectReceiptIn,
  completeEffectReceiptIn,
  readEffectReceiptIn,
} from './memory-receipts'
import { subscriptionLeaseKey, trackingTargetKey } from './memory-state'
import {
  deleteSubscriptionRowIfEndedBeforeIn,
  deleteSubscriptionRowIn,
  findSubscriptionIn,
  insertSubscriptionRowIn,
  laterLiveUntilOf,
  readSessionSubscriptionRowsIn,
  readSubscriptionIn,
  releasePullRequestTrackingIn,
  updateSubscriptionRowIn,
} from './memory-subscriptions'
import { blobHashesPresent, insertBlobRows, readBlobRow } from './memory-blobs'
import {
  changeBlobsUnreferencedIn,
  changesUpdatedAtIn,
  deleteChangeBlobRowsIn,
  readChangeFileIn,
  readChangesIn,
  readChangesSummaryIn,
  upsertChangesIn,
} from './memory-changes'
import {
  contextDigestsReferencedIn,
  contextFileIn,
  listContextFilesIn,
  removeContextFilesIn,
  upsertContextFilesIn,
} from './memory-context-files'
import {
  consumeContextRestorePendingIn,
  markContextRestorePendingIn,
  readContextRestorePendingIn,
} from './memory-context-restore'
import { commitAppendIn, openAppendIn } from './memory-append'
import { insertEventsIn, readEventsIn } from './memory-events'
import { claimNeedingIn } from './memory-claim-next'
import { leasesHeldByIn, writeLeaseIn } from './memory-leases'
import { createThreadIn, ensureThreadIn, readThreadIn, writeThreadHeadIn } from './memory-threads'
import { lastTurnOf, sessionBucketCountsIn, sessionDigestsIn } from './memory-digests'
import { podPeersPlacedIn, podSessionsPlacedIn } from './memory-peers'
import { clearPodParkIn, failPodParkIn, parkPodIn } from './memory-pod-park'
import {
  clearSandboxStatusReasonIn,
  clearTitleFromIn,
  createSessionIn,
  listSessionsIn,
  readNestedChildrenIn,
  readSessionIn,
  setSandboxInstanceIdIn,
  setSandboxStatusIn,
  setSessionArchivedIn,
  setSessionPodAppliedIn,
  setSessionPodDesiredIn,
  setSessionPodDiskIn,
  setSessionPodFailedIn,
  setSessionPodWaitCancelledIn,
  setSessionPodWaitingIn,
  setSessionReadSeqIn,
  setSessionTitleIfUntitledIn,
  setSessionTitleIn,
  takeSessionPodWaitIn,
} from './memory-sessions'
import { refKey, type State } from './memory-state'
import { resolveSessionModelIn, setSessionModelIn } from './memory-session-model'
import { MemoryTxViews } from './memory-tx-views'

export class MemoryTx extends MemoryTxViews implements ControlTx {
  private readonly presentHosts: ReadonlySet<number>
  private readonly pending: SessionChange[]

  constructor(params: {
    state: State
    clock: () => string
    presentHosts: ReadonlySet<number>
    pending: SessionChange[]
  }) {
    super(params.state, params.clock)
    this.presentHosts = params.presentHosts
    this.pending = params.pending
  }

  async now(): Promise<string> {
    return this.clock()
  }

  async resolveSessionModel(params: Parameters<ControlTx['resolveSessionModel']>[0]) {
    return resolveSessionModelIn(params)
  }

  async createSession(params: Parameters<ControlTx['createSession']>[0]): Promise<void> {
    createSessionIn({ state: this.state, ...params })
  }

  async setSessionModel(params: Parameters<ControlTx['setSessionModel']>[0]) {
    const row = this.state.sessions.get(params.sessionId)
    if (row === undefined) return false
    setSessionModelIn({ row, model: params })
    return true
  }

  async setSandboxInstanceId(params: Parameters<ControlTx['setSandboxInstanceId']>[0]) {
    return setSandboxInstanceIdIn({ state: this.state, ...params })
  }

  async setSandboxStatus(params: Parameters<ControlTx['setSandboxStatus']>[0]) {
    const sessionId = setSandboxStatusIn({ state: this.state, ...params })
    if (sessionId === null) return false
    this.pending.push({ sessionId })
    return true
  }

  async clearSandboxStatusReason(params: Parameters<ControlTx['clearSandboxStatusReason']>[0]) {
    const changed = clearSandboxStatusReasonIn({ state: this.state, ...params })
    if (changed) this.pending.push({ sessionId: params.sessionId })
    return changed
  }

  async parkPod(params: Parameters<ControlTx['parkPod']>[0]) {
    const parked = parkPodIn({ state: this.state, ...params })
    await this.notifyWake(params.sessionId)
    this.pending.push({ sessionId: params.sessionId })
    return parked
  }

  async failPodPark(params: Parameters<ControlTx['failPodPark']>[0]) {
    const changed = failPodParkIn({ state: this.state, ...params })
    if (changed) this.pending.push({ sessionId: params.sessionId })
    return changed
  }

  async clearPodPark(params: Parameters<ControlTx['clearPodPark']>[0]) {
    const changed = clearPodParkIn({ state: this.state, ...params })
    if (changed) this.pending.push({ sessionId: params.sessionId })
    return changed
  }

  async readSession(params: { sessionId: string }): Promise<ControlSessionRow | undefined> {
    return readSessionIn({ state: this.state, ...params })
  }

  async readNestedChildren(params: { sessionId: string }): Promise<ControlSessionRow[]> {
    return readNestedChildrenIn({ state: this.state, ...params })
  }

  async readOwnedProjects(params: { userId: string }) {
    const owned = [...this.state.projects].filter(
      ([, project]) => project.ownerUserId === params.userId,
    )
    owned.sort(([, a], [, b]) => a.name.localeCompare(b.name))
    return new Map(owned.map(([id, project]) => [id, project.name]))
  }

  async readProjectOwner(params: { projectId: string }) {
    return this.state.projects.get(params.projectId)?.ownerUserId
  }

  async podSessionsPlaced(params: { podSessionId: string }) {
    return podSessionsPlacedIn({ state: this.state, ...params })
  }

  async podPeersPlaced(params: {
    podSessionId: string
    excludeSessionId: string
  }): Promise<number> {
    return podPeersPlacedIn({ state: this.state, ...params })
  }

  async setSessionPodDesired(params: Parameters<ControlTx['setSessionPodDesired']>[0]) {
    return setSessionPodDesiredIn({ state: this.state, ...params })
  }

  async setSessionPodApplied(params: Parameters<ControlTx['setSessionPodApplied']>[0]) {
    return setSessionPodAppliedIn({ state: this.state, ...params })
  }

  async setSessionPodDisk(params: Parameters<ControlTx['setSessionPodDisk']>[0]) {
    return setSessionPodDiskIn({ state: this.state, ...params })
  }

  async setSessionPodFailed(params: Parameters<ControlTx['setSessionPodFailed']>[0]) {
    return setSessionPodFailedIn({ state: this.state, ...params })
  }

  async setSessionPodWaiting(params: Parameters<ControlTx['setSessionPodWaiting']>[0]) {
    return setSessionPodWaitingIn({ state: this.state, ...params })
  }

  async takeSessionPodWait(params: Parameters<ControlTx['takeSessionPodWait']>[0]) {
    return takeSessionPodWaitIn({ state: this.state, ...params })
  }

  async setSessionPodWaitCancelled(params: Parameters<ControlTx['setSessionPodWaitCancelled']>[0]) {
    return setSessionPodWaitCancelledIn({ state: this.state, ...params })
  }

  async setSessionArchived(params: Parameters<ControlTx['setSessionArchived']>[0]) {
    return setSessionArchivedIn({ state: this.state, ...params })
  }

  async setSessionReadSeq(params: { sessionId: string; seq: number }) {
    return setSessionReadSeqIn({ state: this.state, ...params })
  }

  async lockSession(sessionId: string): Promise<ControlSessionRow | undefined> {
    return readSessionIn({ state: this.state, sessionId })
  }

  async lockPodRetire(_sessionId: string): Promise<void> {}

  async setSessionTitleIfUntitled(params: Parameters<ControlTx['setSessionTitleIfUntitled']>[0]) {
    return setSessionTitleIfUntitledIn({ state: this.state, ...params })
  }

  async setSessionTitle(params: { sessionId: string; title: string }) {
    return setSessionTitleIn({ state: this.state, ...params })
  }

  async clearTitleFrom(params: { sessionId: string; inboxId: number }) {
    return clearTitleFromIn({ state: this.state, ...params })
  }

  async listSessions(params: {
    userId: string
    projectId?: string | undefined
    limit: number
  }): Promise<ControlSessionRow[]> {
    return listSessionsIn({ state: this.state, ...params })
  }

  async listSessionDigests(params: SessionListParams): Promise<SessionDigestPage> {
    return { rows: sessionDigestsIn({ state: this.state, ...params }), now: this.clock() }
  }

  async readMarkReadFacts(sessionId: string): Promise<MarkReadFacts | undefined> {
    const row = this.state.sessions.get(sessionId)
    if (row === undefined || row.deletedAt !== null) return undefined
    return {
      mainThreadId: row.mainThreadId,
      readSeq: row.readSeq ?? null,
      lastTurnSeq: lastTurnOf({ state: this.state, threadId: row.mainThreadId })?.seq ?? null,
    }
  }

  async readMarkReadViews(sessionId: string): Promise<MarkReadViews | undefined> {
    const facts = await this.readMarkReadFacts(sessionId)
    if (facts === undefined) return undefined
    const read = await this.readDigestViews({
      sessionIds: [sessionId],
      threadIds: [facts.mainThreadId],
    })
    return {
      facts,
      thread: read.threads[0],
      view: read.views[0],
      live: read.liveSessionIds.has(sessionId),
      queuedSince: read.queuedSince.get(sessionId) ?? null,
    }
  }

  async countSessionBuckets(params: SessionBucketCountParams): Promise<SessionBucketCounts> {
    return sessionBucketCountsIn({ state: this.state, ...params })
  }

  async createThread(params: {
    threadId: string
    sessionId: string
    visibility: string
  }): Promise<void> {
    createThreadIn({ state: this.state, ...params })
  }

  async ensureThread(params: {
    threadId: string
    sessionId: string
    visibility: string
  }): Promise<void> {
    ensureThreadIn({ state: this.state, ...params })
  }

  async useSnapshot(): Promise<void> {}

  async openAppend(threadId: string): Promise<AppendOpening | undefined> {
    return openAppendIn({ state: this.state, threadId })
  }

  async commitAppend(params: AppendCommit): Promise<boolean> {
    return commitAppendIn({ state: this.state, pending: this.pending, ...params })
  }

  async lockThread(threadId: string): Promise<ThreadRow | undefined> {
    return this.readThread(threadId)
  }

  async readThread(threadId: string): Promise<ThreadRow | undefined> {
    return readThreadIn({ state: this.state, threadId })
  }

  async readThreadWithClock(threadId: string): Promise<ThreadWithClock | undefined> {
    const thread = readThreadIn({ state: this.state, threadId })
    return thread === undefined ? undefined : { thread, now: this.clock() }
  }

  async readThreads(threadIds: readonly string[]): Promise<ThreadRow[]> {
    return threadIds.flatMap((threadId) => {
      const row = readThreadIn({ state: this.state, threadId })
      return row === undefined ? [] : [row]
    })
  }

  async writeThreadHead(params: {
    threadId: string
    expectedHeadSeq: number
    headSeq: number
    headHash: ThreadRow['headHash']
    visibility: string
  }): Promise<boolean> {
    return writeThreadHeadIn({ state: this.state, ...params })
  }

  async insertEvents(rows: readonly StoredEvent[]): Promise<void> {
    insertEventsIn({ state: this.state, rows })
  }

  async insertBlobs(rows: readonly BlobWrite[]): Promise<void> {
    insertBlobRows(this.state.blobs, rows)
  }

  async insertBlobRefs(rows: readonly BlobRefWrite[]): Promise<void> {
    for (const row of rows) this.state.blobRefs.add(refKey(row))
  }

  async readBlob(params: { hash: string }): Promise<BlobRow | undefined> {
    return readBlobRow(this.state.blobs, params.hash)
  }

  async blobsExist(hashes: readonly string[]): Promise<ReadonlySet<string>> {
    return blobHashesPresent(this.state.blobs, hashes)
  }

  async blobReferencedBy(params: { sessionId: string; hash: string }): Promise<boolean> {
    return this.state.blobRefs.has(refKey(params))
  }

  async changeBlobsPresent(hashes: readonly string[]): Promise<ReadonlySet<string>> {
    return new Set(hashes.filter((hash) => this.state.changeBlobs.has(hash)))
  }

  async upsertChanges(params: {
    sessionId: string
    write: WorktreeChangesWrite
    blobs: readonly ChangeBlobWrite[]
  }): Promise<void> {
    upsertChangesIn({
      state: this.state,
      write: params.write,
      blobs: params.blobs,
      at: Date.parse(this.clock()),
    })
    this.pending.push({ sessionId: params.sessionId, domains: [ESessionChangeDomain.Worktree] })
  }

  async readChanges(params: { sessionId: string }): Promise<WorktreeChangesRead[]> {
    return readChangesIn({ state: this.state, ...params })
  }

  async readChangesSummary(params: { sessionId: string }): Promise<WorktreeChangesSummary[]> {
    return readChangesSummaryIn({ state: this.state, ...params })
  }

  async readChangeFile(params: {
    sessionId: string
    checkoutId: string
    path: string
  }): Promise<ChangedFileWrite | undefined> {
    return readChangeFileIn({ state: this.state, ...params })
  }

  async changesUpdatedAt(params: { sessionId: string }): Promise<number | null> {
    return changesUpdatedAtIn({ state: this.state, ...params })
  }

  async changeBlobsUnreferenced(params: {
    olderThanMs: number
    limit: number
  }): Promise<readonly ChangeBlobRow[]> {
    return changeBlobsUnreferencedIn({
      state: this.state,
      now: Date.parse(this.clock()),
      ...params,
    })
  }

  async deleteChangeBlobs(params: { hashes: readonly string[] }): Promise<void> {
    deleteChangeBlobRowsIn({ state: this.state, ...params })
  }

  async upsertContextFiles(params: {
    sessionId: string
    files: readonly ContextFileWrite[]
  }): Promise<void> {
    upsertContextFilesIn({ state: this.state, at: Date.parse(this.clock()), ...params })
  }

  async removeContextFiles(params: { sessionId: string; paths: readonly string[] }): Promise<void> {
    removeContextFilesIn({ state: this.state, ...params })
  }

  async listContextFiles(params: { sessionId: string }): Promise<readonly ContextFileRow[]> {
    return listContextFilesIn({ state: this.state, ...params })
  }

  async markContextRestorePending(params: { sessionId: string; at: string }): Promise<boolean> {
    return markContextRestorePendingIn({ state: this.state, ...params })
  }

  async readContextRestorePending(params: { sessionId: string }): Promise<string | undefined> {
    return readContextRestorePendingIn({ state: this.state, ...params })
  }

  async consumeContextRestorePending(params: {
    sessionId: string
    pendingAt: string
  }): Promise<boolean> {
    return consumeContextRestorePendingIn({ state: this.state, ...params })
  }

  async contextFileOf(params: { sessionId: string; path: string }): Promise<ContextFileRow | null> {
    return contextFileIn({ state: this.state, ...params })
  }

  async contextDigestsReferenced(params: {
    digests: readonly string[]
  }): Promise<ReadonlySet<string>> {
    return contextDigestsReferencedIn({ state: this.state, ...params })
  }

  lockContextDigest(_params: { digest: string }): Promise<void> {
    return Promise.resolve()
  }

  async readEventCursor(params: { threadId: string; seq: number }) {
    const row = this.state.events.get(params.threadId)?.find((event) => event.seq === params.seq)
    return row === undefined ? undefined : { seq: row.seq, hash: row.hash }
  }

  async readEvents(params: ReadEventsParams): Promise<StoredEvent[]> {
    return readEventsIn({ state: this.state, ...params })
  }

  async readLease(sessionId: string): Promise<Lease | undefined> {
    const lease = this.state.leases.get(sessionId)
    return lease === undefined ? undefined : { ...lease }
  }

  async readLeases(sessionIds: readonly string[]): Promise<Lease[]> {
    return sessionIds.flatMap((sessionId) => {
      const lease = this.state.leases.get(sessionId)
      return lease === undefined ? [] : [{ ...lease }]
    })
  }

  async readDigestViews(params: {
    sessionIds: readonly string[]
    threadIds: readonly string[]
  }): Promise<DigestViewRows> {
    const leases = await this.readLeases(params.sessionIds)
    const queuedSince = new Map<string, string>()
    for (const entry of await this.firstUnconsumedMessages({ sessionIds: params.sessionIds })) {
      const since = queuedSinceOfInbox([entry])
      if (since !== null) queuedSince.set(entry.sessionId, since)
    }
    return {
      threads: await this.readThreads(params.threadIds),
      views: await this.readSessionViews(params.sessionIds),
      leases,
      liveSessionIds: new Set(
        leases.flatMap((lease) =>
          lease.holderHostId !== null && this.presentHosts.has(lease.holderHostId)
            ? [lease.sessionId]
            : [],
        ),
      ),
      queuedSince,
      pullRequests: await this.readTrackedPullRequests(params.sessionIds),
    }
  }

  async leasesHeldBy(params: { hostId: number; limit: number }): Promise<Lease[]> {
    return leasesHeldByIn({ state: this.state, ...params })
  }
  async lockLease(sessionId: string): Promise<Lease | undefined> {
    return this.readLease(sessionId)
  }

  async shareLease(sessionId: string): Promise<Lease | undefined> {
    return this.readLease(sessionId)
  }

  async writeLease(params: { lease: Lease; expectedEpoch: number }): Promise<boolean> {
    return writeLeaseIn({ state: this.state, ...params })
  }

  async claimNeeding(params: {
    hostId: number
    now: string
    limit: number
  }): Promise<ClaimedBatch> {
    return claimNeedingIn({ state: this.state, presentHosts: this.presentHosts, ...params })
  }

  async allocateInboxId(sessionId: string): Promise<number> {
    return allocateInboxIdIn({ state: this.state, sessionId })
  }

  async insertInboxEntry(entry: InboxEntry): Promise<void> {
    insertInboxEntryIn({ state: this.state, entry })
  }

  async readInboxEntry(params: { sessionId: string; inboxId: number }) {
    return readInboxEntryIn({ state: this.state, ...params })
  }

  async markInboxConsumed(params: {
    sessionId: string
    inboxId: number
    seq: number
  }): Promise<boolean> {
    return markInboxConsumedIn({ state: this.state, ...params })
  }

  async deleteInboxEntry(params: { sessionId: string; inboxId: number }): Promise<boolean> {
    return deleteInboxEntryIn({ state: this.state, ...params })
  }

  async readInboxEntries(params: {
    sessionId: string
    afterId: number
    limit: number
    excludeKind?: string | undefined
    forThread: ThreadId | null
  }) {
    return readInboxEntriesIn({ state: this.state, ...params })
  }

  async firstUnconsumedMessages(params: { sessionIds: readonly string[] }) {
    return firstUnconsumedMessagesIn({ state: this.state, ...params })
  }

  async recentInboxEntries(params: {
    sessionId: string
    limit: number
    forThread: ThreadId | null
  }) {
    return recentInboxEntriesIn({ state: this.state, ...params })
  }

  async notifyWake(sessionId: string): Promise<void> {
    this.state.notifications.push(sessionId)
  }

  async announce(change: SessionChange): Promise<void> {
    this.pending.push({ ...change })
  }

  async announceAll(changes: readonly SessionChange[]): Promise<void> {
    for (const change of changes) this.pending.push({ ...change })
  }

  async upsertSubscriptionLease(params: SubscriptionLease & { expiresAt: string }) {
    this.state.subscriptionLeases.set(subscriptionLeaseKey(params), {
      ...params,
      events: [...params.events],
    })
  }

  async deleteSubscriptionLease(params: SubscriptionLeaseKey): Promise<boolean> {
    return this.state.subscriptionLeases.delete(subscriptionLeaseKey(params))
  }

  async findSubscription(key: SubscriptionKey): Promise<SubscriptionRow | undefined> {
    return findSubscriptionIn({ state: this.state, key })
  }

  async lockSubscriptionKey(_key: SubscriptionKey): Promise<void> {}

  async readSubscription(subscriptionId: string): Promise<SubscriptionRow | undefined> {
    return readSubscriptionIn({ state: this.state, subscriptionId })
  }

  async readSessionSubscriptionRows(sessionId: string): Promise<SubscriptionRow[]> {
    return readSessionSubscriptionRowsIn({ state: this.state, sessionId })
  }

  async insertSubscriptionRow(row: SubscriptionDraft): Promise<WrittenSubscriptionRow> {
    return insertSubscriptionRowIn({ state: this.state, row })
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
    return updateSubscriptionRowIn({ state: this.state, ...params })
  }

  async deleteSubscriptionRow(subscriptionId: string): Promise<boolean> {
    return deleteSubscriptionRowIn({ state: this.state, subscriptionId })
  }

  async deleteSubscriptionRowIfEndedBefore(params: {
    subscriptionId: string
    at: string
  }): Promise<boolean> {
    return deleteSubscriptionRowIfEndedBeforeIn({ state: this.state, ...params })
  }

  async upsertTrackingTarget(params: TrackingTarget): Promise<void> {
    const key = trackingTargetKey(params)
    const held = this.state.trackingTargets.get(key)
    const liveUntil =
      held === undefined
        ? params.liveUntil
        : laterLiveUntilOf(held.liveUntil ?? null, params.liveUntil)
    this.state.trackingTargets.set(key, { ...params, liveUntil })
  }

  async releasePullRequestTracking(params: ReleasePullRequestTrackingParams): Promise<void> {
    releasePullRequestTrackingIn({ state: this.state, ...params })
  }

  async hostPresent(hostId: number): Promise<boolean> {
    return this.presentHosts.has(hostId)
  }

  async hostsPresent(hostIds: readonly number[]): Promise<ReadonlySet<number>> {
    return new Set(hostIds.filter((hostId) => this.presentHosts.has(hostId)))
  }

  async lockRoutine(routineId: string): Promise<RoutineRow | undefined> {
    return lockRoutineIn({ state: this.state, routineId })
  }

  async readRoutine(routineId: string): Promise<RoutineRow | undefined> {
    return readRoutineIn({ state: this.state, routineId })
  }

  async advanceRoutine(params: AdvanceRoutineParams): Promise<boolean> {
    return advanceRoutineIn({ state: this.state, ...params })
  }

  async insertRoutineRun(params: InsertRoutineRunParams): Promise<void> {
    await insertRoutineRunIn({ state: this.state, ...params })
  }

  async insertRoutine(row: RoutineRow): Promise<void> {
    await insertRoutineIn({ state: this.state, row })
  }

  async updateRoutine(row: RoutineRow): Promise<void> {
    await updateRoutineIn({ state: this.state, row })
  }

  async deleteRoutine(routineId: string): Promise<void> {
    await deleteRoutineIn({ state: this.state, routineId })
  }

  async claimEffectReceipt(params: EffectReceiptKey): Promise<EffectReceiptClaim> {
    return claimEffectReceiptIn({ state: this.state, ...params })
  }

  async readEffectReceipt(params: EffectReceiptKey): Promise<JsonValue | undefined> {
    return readEffectReceiptIn({ state: this.state, ...params })
  }

  async completeEffectReceipt(params: EffectReceiptKey & { result: JsonValue }): Promise<void> {
    completeEffectReceiptIn({ state: this.state, ...params })
  }
}
