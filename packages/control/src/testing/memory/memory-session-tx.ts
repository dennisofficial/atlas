import type { SessionTx } from '../../port'
import { markReadFactsIn, readMarkReadViewsIn } from './memory-digest-views'
import { sessionBucketCountsIn, sessionDigestsIn } from './memory-digests'
import { podPeersPlacedIn, podSessionsPlacedIn } from './memory-peers'
import { clearPodParkIn, failPodParkIn, parkPodIn } from './memory-pod-park'
import {
  setSessionPodAppliedIn,
  setSessionPodDesiredIn,
  setSessionPodDiskIn,
  setSessionPodFailedIn,
  setSessionPodWaitCancelledIn,
  setSessionPodWaitingIn,
  takeSessionPodWaitIn,
} from './memory-pod-size'
import { resolveSessionModelIn, setSessionModelIn } from './memory-session-model'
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
  setSessionReadSeqIn,
  setSessionTitleIfUntitledIn,
  setSessionTitleIn,
} from './memory-sessions'
import type { MemoryTxScope } from './memory-tx-scope'

export const sessionTxOf = ({ state, clock, presentHosts, pending }: MemoryTxScope): SessionTx => ({
  async now() {
    return clock()
  },
  async useSnapshot() {},
  async resolveSessionModel(params) {
    return resolveSessionModelIn(params)
  },
  async createSession(params) {
    createSessionIn({ state, ...params })
  },
  async setSessionModel(params) {
    const row = state.sessions.get(params.sessionId)
    if (row === undefined) return false
    setSessionModelIn({ row, model: params })
    return true
  },
  async setSandboxInstanceId(params) {
    return setSandboxInstanceIdIn({ state, ...params })
  },
  async setSandboxStatus(params) {
    const sessionId = setSandboxStatusIn({ state, ...params })
    if (sessionId === null) return false
    pending.push({ sessionId })
    return true
  },
  async clearSandboxStatusReason(params) {
    const changed = clearSandboxStatusReasonIn({ state, ...params })
    if (changed) pending.push({ sessionId: params.sessionId })
    return changed
  },
  async parkPod(params) {
    const parked = parkPodIn({ state, ...params })
    state.notifications.push(params.sessionId)
    pending.push({ sessionId: params.sessionId })
    return parked
  },
  async failPodPark(params) {
    const changed = failPodParkIn({ state, ...params })
    if (changed) pending.push({ sessionId: params.sessionId })
    return changed
  },
  async clearPodPark(params) {
    const changed = clearPodParkIn({ state, ...params })
    if (changed) pending.push({ sessionId: params.sessionId })
    return changed
  },
  async readSession(params) {
    return readSessionIn({ state, ...params })
  },
  async lockSession(sessionId) {
    return readSessionIn({ state, sessionId })
  },
  async readNestedChildren(params) {
    return readNestedChildrenIn({ state, ...params })
  },
  async readOwnedProjects(params) {
    const owned = [...state.projects].filter(([, project]) => project.ownerUserId === params.userId)
    owned.sort(([, a], [, b]) => a.name.localeCompare(b.name))
    return new Map(owned.map(([id, project]) => [id, project.name]))
  },
  async readProjectOwner(params) {
    return state.projects.get(params.projectId)?.ownerUserId
  },
  async podSessionsPlaced(params) {
    return podSessionsPlacedIn({ state, ...params })
  },
  async podPeersPlaced(params) {
    return podPeersPlacedIn({ state, ...params })
  },
  async lockPodRetire() {},
  async setSessionPodDesired(params) {
    return setSessionPodDesiredIn({ state, ...params })
  },
  async setSessionPodApplied(params) {
    return setSessionPodAppliedIn({ state, ...params })
  },
  async setSessionPodDisk(params) {
    return setSessionPodDiskIn({ state, ...params })
  },
  async setSessionPodFailed(params) {
    return setSessionPodFailedIn({ state, ...params })
  },
  async setSessionPodWaiting(params) {
    return setSessionPodWaitingIn({ state, ...params })
  },
  async takeSessionPodWait(params) {
    return takeSessionPodWaitIn({ state, ...params })
  },
  async setSessionPodWaitCancelled(params) {
    return setSessionPodWaitCancelledIn({ state, ...params })
  },
  async setSessionArchived(params) {
    return setSessionArchivedIn({ state, ...params })
  },
  async setSessionReadSeq(params) {
    return setSessionReadSeqIn({ state, ...params })
  },
  async setSessionTitleIfUntitled(params) {
    return setSessionTitleIfUntitledIn({ state, ...params })
  },
  async setSessionTitle(params) {
    return setSessionTitleIn({ state, ...params })
  },
  async clearTitleFrom(params) {
    return clearTitleFromIn({ state, ...params })
  },
  async listSessions(params) {
    return listSessionsIn({ state, ...params })
  },
  async listSessionDigests(params) {
    return { rows: sessionDigestsIn({ state, ...params }), now: clock() }
  },
  async readMarkReadFacts(sessionId) {
    return markReadFactsIn({ state, sessionId })
  },
  async readMarkReadViews(sessionId) {
    return readMarkReadViewsIn({ state, presentHosts, sessionId })
  },
  async countSessionBuckets(params) {
    return sessionBucketCountsIn({ state, ...params })
  },
})
