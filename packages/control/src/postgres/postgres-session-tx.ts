import type { Tx } from '@dltech/atlas-db'

import type { SessionTx } from '../session-port'
import { markReadFactsIn, sessionDigestsIn } from './postgres-digests'
import { readMarkReadViewsIn } from './postgres-digest-views'
import { podPeersPlacedIn, podSessionsPlacedIn } from './postgres-peers'
import { clearPodParkIn, failPodParkIn, parkPodIn } from './postgres-pod-park'
import { lockPodRetireOfSessionIn } from './postgres-pod-retire-lock'
import {
  setSessionPodAppliedIn,
  setSessionPodDesiredIn,
  setSessionPodDiskIn,
  setSessionPodFailedIn,
  setSessionPodWaitCancelledIn,
  setSessionPodWaitingIn,
  takeSessionPodWaitIn,
} from './postgres-pod-size'
import { ownedProjectsIn, projectOwnerIn } from './postgres-projects'
import { sessionBucketCountsIn } from './postgres-session-buckets'
import { resolveSessionModelIn } from './postgres-session-model'
import {
  clearSandboxStatusReasonIn,
  clearTitleFromIn,
  createSessionIn,
  readNestedChildrenIn,
  readSessionIn,
  setSandboxInstanceIdIn,
  setSandboxStatusIn,
  setSessionArchivedIn,
  setSessionModelIn,
  setSessionReadSeqIn,
  setSessionTitleIfUntitledIn,
  setSessionTitleIn,
} from './postgres-session-writes'
import { listSessionsIn } from './postgres-threads'

const nowIn = async (tx: Tx): Promise<string> => {
  const [row] = await tx.query(
    tx.raw.sql`SELECT clock_timestamp() AS "at"`
      .returnsRow({ at: tx.sql.public.Session.columns.createdAt })
      .build(),
  )
  if (row === undefined) throw new Error('database returned no clock reading')
  return row.at.toISOString()
}

export const sessionTxOf = (tx: Tx): SessionTx => ({
  async parkPod(params) {
    return parkPodIn({ tx, ...params })
  },
  async failPodPark(params) {
    return failPodParkIn({ tx, ...params })
  },
  async clearPodPark(params) {
    return clearPodParkIn({ tx, ...params })
  },
  async lockPodRetire(sessionId) {
    await lockPodRetireOfSessionIn({ tx, sessionId })
  },
  async setSessionPodDesired(params) {
    return setSessionPodDesiredIn({
      tx,
      sessionId: params.sessionId,
      vcpus: params.vcpus,
      memoryGb: params.memoryGb,
      generation: params.generation,
      ...(params.diskGb === undefined ? {} : { diskGb: params.diskGb }),
    })
  },
  async setSessionPodApplied(params) {
    return setSessionPodAppliedIn({
      tx,
      sessionId: params.sessionId,
      vcpus: params.vcpus,
      memoryGb: params.memoryGb,
      generation: params.generation,
    })
  },
  async setSessionPodDisk(params) {
    return setSessionPodDiskIn({ tx, sessionId: params.sessionId, diskGb: params.diskGb })
  },
  async setSessionPodFailed(params) {
    return setSessionPodFailedIn({
      tx,
      sessionId: params.sessionId,
      generation: params.generation,
      error: params.error,
    })
  },
  async setSessionPodWaiting(params) {
    return setSessionPodWaitingIn({
      tx,
      sessionId: params.sessionId,
      generation: params.generation,
      since: params.since,
    })
  },
  async takeSessionPodWait(params) {
    return takeSessionPodWaitIn({
      tx,
      sessionId: params.sessionId,
      generation: params.generation,
      since: params.since,
    })
  },
  async setSessionPodWaitCancelled(params) {
    return setSessionPodWaitCancelledIn({
      tx,
      sessionId: params.sessionId,
      generation: params.generation,
      vcpus: params.vcpus,
      memoryGb: params.memoryGb,
    })
  },
  async podSessionsPlaced(params) {
    return podSessionsPlacedIn({ tx, ...params })
  },
  async podPeersPlaced(params) {
    return podPeersPlacedIn({ tx, ...params })
  },
  async now() {
    return nowIn(tx)
  },
  async useSnapshot() {
    await tx.execute(
      tx.raw.sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`.affectedCount().build(),
    )
  },
  async resolveSessionModel(params) {
    return resolveSessionModelIn({ tx, ...params })
  },
  async createSession(params) {
    await createSessionIn({ tx, ...params })
  },
  async setSessionModel(params) {
    return setSessionModelIn({ tx, ...params })
  },
  async setSandboxInstanceId(params) {
    return setSandboxInstanceIdIn({ tx, ...params })
  },
  async setSandboxStatus(params) {
    return setSandboxStatusIn({ tx, ...params })
  },
  async clearSandboxStatusReason(params) {
    return clearSandboxStatusReasonIn({ tx, ...params })
  },
  async readSession(params) {
    return readSessionIn({ tx, sessionId: params.sessionId, lock: false })
  },
  async lockSession(sessionId) {
    return readSessionIn({ tx, sessionId, lock: true })
  },
  async readNestedChildren(params) {
    return readNestedChildrenIn({ tx, sessionId: params.sessionId })
  },
  async readOwnedProjects(params) {
    return ownedProjectsIn({ tx, ...params })
  },
  async readProjectOwner(params) {
    return projectOwnerIn({ tx, ...params })
  },
  async setSessionArchived(params) {
    return setSessionArchivedIn({ tx, ...params })
  },
  async setSessionReadSeq(params) {
    return setSessionReadSeqIn({ tx, ...params })
  },
  async setSessionTitleIfUntitled(params) {
    return setSessionTitleIfUntitledIn({ tx, ...params })
  },
  async setSessionTitle(params) {
    return setSessionTitleIn({ tx, ...params })
  },
  async clearTitleFrom(params) {
    return clearTitleFromIn({ tx, ...params })
  },
  async listSessions(params) {
    return listSessionsIn({ tx, ...params })
  },
  async listSessionDigests(params) {
    const read = await sessionDigestsIn({ tx, ...params })
    return { rows: read.rows, now: read.now ?? (await nowIn(tx)) }
  },
  async readMarkReadFacts(sessionId) {
    return markReadFactsIn({ tx, sessionId })
  },
  async readMarkReadViews(sessionId) {
    return readMarkReadViewsIn({ tx, sessionId })
  },
  async countSessionBuckets(params) {
    return sessionBucketCountsIn({ tx, ...params })
  },
})
