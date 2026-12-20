import type { RunFailure } from '@dltech/atlas-core'

import type { StopReason } from './controls'

export enum EAgentStatus {
  Idle = 'idle',
  Running = 'running',
  Stopping = 'stopping',
  Paused = 'paused',
  AwaitingApproval = 'awaiting-approval',
  Completed = 'completed',
  Cancelled = 'cancelled',
  Failed = 'failed',
  Recoverable = 'recoverable',
}

export type AgentStatus = {
  status: EAgentStatus
  pendingInputs: number
  callId?: string | undefined
  stopReason?: StopReason | undefined
  /** Why the last turn failed, when the thread is `failed`. */
  failure?: RunFailure | undefined
}

export type LifecycleMark = {
  status:
    | EAgentStatus.Completed
    | EAgentStatus.Stopping
    | EAgentStatus.Failed
    | EAgentStatus.Paused
    | EAgentStatus.Cancelled
  through?: number | undefined
  reply?: { runId: string; seq: number } | undefined
  pendingAtPause?: number | undefined
  stopReason?: StopReason | undefined
}

export type RuntimeSnapshot = {
  events: readonly unknown[]
  live: boolean
  pendingInputs: number
  mark?: LifecycleMark | undefined
  /** The highest unconsumed inbox id, when the thread has pending inputs. */
  lastPendingId?: number | undefined
}
