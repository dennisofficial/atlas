import type {
  CheckpointKey,
  CheckpointWrite,
  ControlTx,
  PrHead,
  PrRef,
  SessionBranchRow,
  SessionPullRequestRow,
  SessionViewRow,
  TrackedPullRequestRow,
} from '../../port'
import {
  pruneCheckpointsIn,
  queuedThreadIdsIn,
  readCheckpointHeadersIn,
  readCheckpointRowIn,
  readThreadSummariesIn,
  sweepStaleCheckpointsIn,
  upsertCheckpointIn,
} from './memory-checkpoints'
import type { State } from './memory-state'
import {
  insertSessionBranchesIn,
  insertSessionPullRequestsIn,
  readSessionViewIn,
  readTrackedPullRequestsIn,
  sessionsTrackingHeadIn,
  sessionsTrackingPullRequestIn,
  writeSessionViewIn,
} from './memory-views'

export class MemoryTxViews {
  protected readonly state: State
  protected readonly clock: () => string

  constructor(state: State, clock: () => string) {
    this.state = state
    this.clock = clock
  }

  async readSessionView(sessionId: string): Promise<SessionViewRow | undefined> {
    return readSessionViewIn({ state: this.state, sessionId })
  }

  async readSessionViews(sessionIds: readonly string[]): Promise<SessionViewRow[]> {
    return sessionIds.flatMap((sessionId) => {
      const row = readSessionViewIn({ state: this.state, sessionId })
      return row === undefined ? [] : [row]
    })
  }

  async readCheckpointHeaders(params: Parameters<ControlTx['readCheckpointHeaders']>[0]) {
    return readCheckpointHeadersIn({ state: this.state, ...params })
  }

  async readCheckpointRow(key: CheckpointKey) {
    return readCheckpointRowIn({ state: this.state, key })
  }

  async upsertCheckpoint(row: CheckpointWrite): Promise<boolean> {
    return upsertCheckpointIn({ state: this.state, row, now: this.clock() })
  }

  async pruneCheckpoints(params: Parameters<ControlTx['pruneCheckpoints']>[0]): Promise<void> {
    pruneCheckpointsIn({ state: this.state, ...params })
  }

  async sweepStaleCheckpoints(
    params: Parameters<ControlTx['sweepStaleCheckpoints']>[0],
  ): Promise<void> {
    sweepStaleCheckpointsIn({ state: this.state, now: this.clock(), ...params })
  }

  async readThreadSummaries(params: Parameters<ControlTx['readThreadSummaries']>[0]) {
    return readThreadSummariesIn({ state: this.state, ...params })
  }

  async queuedThreadIds(params: { sessionId: string }): Promise<string[]> {
    return queuedThreadIdsIn({ state: this.state, ...params })
  }

  async writeSessionView(row: SessionViewRow): Promise<void> {
    writeSessionViewIn({ state: this.state, row })
  }

  async insertSessionBranches(rows: readonly SessionBranchRow[]): Promise<void> {
    insertSessionBranchesIn({ state: this.state, rows })
  }

  async insertSessionPullRequests(rows: readonly SessionPullRequestRow[]): Promise<void> {
    insertSessionPullRequestsIn({ state: this.state, rows })
  }

  async sessionsTrackingHead(head: PrHead): Promise<string[]> {
    return sessionsTrackingHeadIn({ state: this.state, head })
  }

  async sessionsTrackingPullRequest(pullRequest: PrRef): Promise<string[]> {
    return sessionsTrackingPullRequestIn({ state: this.state, pullRequest })
  }

  async readTrackedPullRequests(sessionIds: readonly string[]): Promise<TrackedPullRequestRow[]> {
    return readTrackedPullRequestsIn({ state: this.state, sessionIds })
  }
}
