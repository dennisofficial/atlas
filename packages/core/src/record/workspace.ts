import { z } from 'zod'

import type { RecordEvent } from './event'
import { INBOX_KIND_STOP, type InboxEntry } from './inbox'
import { ESandboxWakeOutcome } from './sandbox-wake'
import { withinLatestAttempt } from './workspace-attempts'

export const workspacePreparedSchema = z.object({
  type: z.literal('workspace-prepared'),
  warnings: z.array(z.string()).optional(),
  instanceId: z.string().optional(),
})

export const workspacePrepareFailedSchema = z.object({
  type: z.literal('workspace-prepare-failed'),
  reason: z.string(),
  inboxHead: z.number().int().min(0),
  attempt: z.number().int().min(1).optional(),
})

export const workspaceAttemptStartedSchema = z.object({
  type: z.literal('workspace-attempt-started'),
  attempt: z.number().int().min(1),
})

export enum EWorkspaceStep {
  Sandbox = 'sandbox',
  Daemon = 'daemon',
  Clone = 'clone',
  Setup = 'setup',
}

export enum EWorkspaceStepState {
  Started = 'started',
  Done = 'done',
  Failed = 'failed',
  Interrupted = 'interrupted',
}

export enum EWorkspaceStepOutcome {
  Created = 'created',
  Resumed = 'resumed',
  Skipped = 'skipped',
}

export enum EWorkspaceRepoState {
  Pending = 'pending',
  Cloning = 'cloning',
  Done = 'done',
  Failed = 'failed',
}

export const workspaceStepRepoSchema = z.object({
  repo: z.string(),
  state: z.enum(EWorkspaceRepoState),
  reason: z.string().optional(),
})

export const workspaceStepSchema = z.object({
  type: z.literal('workspace-step'),
  step: z.enum(EWorkspaceStep),
  state: z.enum(EWorkspaceStepState),
  outcome: z.enum(EWorkspaceStepOutcome).optional(),
  reason: z.string().optional(),
  repos: z.array(workspaceStepRepoSchema).optional(),
  command: z.string().optional(),
  output: z.string().optional(),
  attempt: z.number().int().min(1).optional(),
})

export type WorkspaceStepRepo = z.infer<typeof workspaceStepRepoSchema>

export type WorkspaceStep = z.infer<typeof workspaceStepSchema>
export type WorkspaceStepReport = Omit<WorkspaceStep, 'type'>

export type WorkspacePrepared = z.infer<typeof workspacePreparedSchema>
export type WorkspacePrepareFailed = z.infer<typeof workspacePrepareFailedSchema>
export type WorkspaceAttemptStarted = z.infer<typeof workspaceAttemptStartedSchema>

export enum EWorkspaceState {
  Unprepared = 'unprepared',
  Preparing = 'preparing',
  Prepared = 'prepared',
  Failed = 'failed',
}

export type PrepareFailure = { inboxHead: number; reason: string; at: string }

export const countsAsPrepared = (event: RecordEvent): boolean =>
  event.type === 'workspace-prepared' || event.type === 'user-said'

export const isWorkspacePrepared = (events: readonly RecordEvent[]): boolean =>
  events.some(countsAsPrepared)

export const preparedBeforeOf = (events: readonly RecordEvent[]): boolean =>
  events.some((event) => event.type === 'workspace-prepared')

export const lastPrepareFailure = (events: readonly RecordEvent[]): PrepareFailure | undefined => {
  const failures = withinLatestAttempt({
    events,
    keep: (event): event is Extract<RecordEvent, { type: 'workspace-prepare-failed' }> =>
      event.type === 'workspace-prepare-failed',
  })
  const failed = failures.at(-1)
  if (failed === undefined) return undefined
  return { inboxHead: failed.inboxHead, reason: failed.reason, at: failed.at }
}

export const WAKE_FAILURES_BEFORE_HOLD = 1

const resetsWakeFailures = (event: RecordEvent): boolean =>
  event.type === 'user-said' ||
  (event.type === 'sandbox-wake-ended' && event.outcome === ESandboxWakeOutcome.Ready)

export const wakeFailureOf = (events: readonly RecordEvent[]): PrepareFailure | undefined => {
  const since = events.slice(events.findLastIndex(resetsWakeFailures) + 1)
  const failures = since.filter(
    (event): event is Extract<RecordEvent, { type: 'sandbox-wake-ended' }> =>
      event.type === 'sandbox-wake-ended' && event.outcome === ESandboxWakeOutcome.Failed,
  )
  if (failures.length < WAKE_FAILURES_BEFORE_HOLD) return undefined
  const heads = failures.flatMap((event) =>
    event.inboxHead === undefined ? [] : [event.inboxHead],
  )
  const last = failures.at(-1)
  if (heads.length === 0 || last === undefined) return undefined
  return { inboxHead: Math.max(...heads), reason: last.reason ?? '', at: last.at }
}

export const activeFailure = (events: readonly RecordEvent[]): PrepareFailure | undefined =>
  preparedBeforeOf(events) ? wakeFailureOf(events) : lastPrepareFailure(events)

export const actionableInboxIds = (args: {
  entries: readonly Pick<InboxEntry, 'inboxId' | 'kind'>[]
  failure: Pick<PrepareFailure, 'inboxHead'> | undefined
}): number[] =>
  args.entries
    .filter(
      (entry) =>
        entry.kind === INBOX_KIND_STOP ||
        args.failure === undefined ||
        entry.inboxId > args.failure.inboxHead,
    )
    .map((entry) => entry.inboxId)

export const failureHoldsResume = (args: {
  failure: Pick<PrepareFailure, 'inboxHead'> | undefined
  inputPending: boolean
}): boolean => args.failure !== undefined && !args.inputPending

export type WorkspaceRecord = { prepared: boolean; failure: PrepareFailure | undefined }

export const NO_WORKSPACE_RECORD: WorkspaceRecord = { prepared: false, failure: undefined }

export type WorkspaceStateView = {
  state: EWorkspaceState
  retryPending: boolean
  failure: PrepareFailure | undefined
}

export const workspaceRecordOf = (events: readonly RecordEvent[]): WorkspaceRecord => ({
  prepared: preparedBeforeOf(events),
  failure: lastPrepareFailure(events),
})

export const workspaceStateOf = (args: {
  events: readonly RecordEvent[]
  preparing: boolean
  pendingMessageIds: readonly number[]
}): WorkspaceStateView =>
  workspaceStateFrom({
    record: workspaceRecordOf(args.events),
    preparing: args.preparing,
    pendingMessageIds: args.pendingMessageIds,
  })

export const workspaceStateFrom = (args: {
  record: WorkspaceRecord
  preparing: boolean
  pendingMessageIds: readonly number[]
}): WorkspaceStateView => {
  if (args.record.prepared) {
    return { state: EWorkspaceState.Prepared, retryPending: false, failure: undefined }
  }
  const failure = args.record.failure
  if (args.preparing) return { state: EWorkspaceState.Preparing, retryPending: false, failure }
  if (failure === undefined) {
    return { state: EWorkspaceState.Unprepared, retryPending: false, failure }
  }
  return {
    state: EWorkspaceState.Failed,
    retryPending: args.pendingMessageIds.some((id) => id > failure.inboxHead),
    failure,
  }
}
