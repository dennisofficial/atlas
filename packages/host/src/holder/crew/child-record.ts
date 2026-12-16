import {
  EAgentLostCause,
  type AgentLost,
  type Attachment,
  type EAgentStatus,
  type EventDraft,
  type IdPort,
  type ThreadId,
} from '@dltech/atlas-core'
import { settleCrashedCalls } from '@dltech/atlas-agent'
import type { SubagentSaid, WorktreeEntryInfo } from '@dltech/atlas-plugin-sdk'

import { crashSettleOf } from '../crash-settle'
import type { HeldSessionDeps } from '../held-session-deps'
import type { SessionRuntime } from '../ports'
import type { LeaseLostError, SessionRecord } from '../record/record-adapter'
import { SessionRecord as RecordAdapter } from '../record/record-adapter'
import type { CrewSender } from './child-message'
import { ChildFiles } from './child-files'

export type ChildKey = { agentId: ThreadId; stepKey: string; callId?: string | undefined }

export type ChildRunArgs = {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  parentRecord: SessionRecord
  parentThreadId: ThreadId
  epoch: number
  key?: ChildKey | undefined
  agentType: string
  intent: string
  group?: string | undefined
  groupHold?: ((draft: EventDraft) => EventDraft) | undefined
  postHold?: ((post: () => Promise<void>) => Promise<void>) | undefined
  worktree?: WorktreeEntryInfo | undefined
  signal: AbortSignal
  onLeaseLost(error: LeaseLostError): void
  saySibling(said: {
    agentId: string
    text: string
    from: CrewSender
    clientId?: string | undefined
    attachments?: readonly Attachment[] | undefined
  }): Promise<SubagentSaid | undefined>
}

export type AdoptedChildArgs = ChildRunArgs & {
  agentId: ThreadId
  spawnedAt: string
  settled?: { status: EAgentStatus; endedAt: string } | undefined
}

type RecordArgs = {
  args: ChildRunArgs
  files?: ChildFiles
  agentId: ThreadId
  onLeaseLost(error: LeaseLostError): void
}

export const childRecordOf = (spec: RecordArgs): Promise<SessionRecord> => {
  const files = spec.files ?? new ChildFiles()
  return RecordAdapter.open({
    onRestoreResults: (events) => files.restore(events),
    onCommitted: (events) => files.committed({ events, child: spec.args, agentId: spec.agentId }),
    plane: spec.args.deps.plane,
    threadId: spec.agentId,
    epoch: spec.args.epoch,
    timers: spec.args.deps.timers,
    remoteCalls: spec.args.runtime.remoteCalls,
    daemonTools: spec.args.runtime.daemonTools,
    windowed: false,
    views: spec.args.deps.pluginViews,
    foldVersion: spec.args.deps.foldVersion,
    ...(spec.args.runtime.pictures === undefined ? {} : { pictures: spec.args.runtime.pictures }),
    ...(spec.args.runtime.captures === undefined ? {} : { captures: spec.args.runtime.captures }),
    appendRetryMs: spec.args.deps.appendRetryMs,
    onLeaseLost: spec.onLeaseLost,
    nowIso: () => new Date(spec.args.deps.timers.now()).toISOString(),
    ...(spec.args.deps.log === undefined ? {} : { log: spec.args.deps.log }),
  })
}

export type AdoptRecordResult = { ok: true; record: SessionRecord } | { ok: false; lost: AgentLost }

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const settleCallsOf = (spec: RecordArgs & { record: SessionRecord }): Promise<unknown> =>
  settleCrashedCalls({
    record: spec.record,
    ids: spec.args.deps.ids,
    threadId: spec.agentId,
    settleOf: (call) => crashSettleOf({ runtime: spec.args.runtime, record: spec.record, call }),
  })

export const adoptRecordOf = async (spec: RecordArgs): Promise<AdoptRecordResult> => {
  let opened: SessionRecord
  try {
    opened = await childRecordOf(spec)
  } catch (error) {
    return {
      ok: false,
      lost: { cause: EAgentLostCause.RecordUnreadable, detail: messageOf(error) },
    }
  }
  if (opened.eventCache().currentHead().seq === 0)
    return {
      ok: false,
      lost: { cause: EAgentLostCause.NeverStarted, detail: 'its log holds no events' },
    }
  await settleCallsOf({ ...spec, record: opened })
  return { ok: true, record: opened }
}

export const holdsWorktreeOf = (record: Pick<SessionRecord, 'eventCache'>): boolean =>
  record.eventCache().hostState().marks.holdsWorktree

export const seedWorktreeOf = (spec: {
  record: SessionRecord
  ids: IdPort
  agentId: ThreadId
  worktree: WorktreeEntryInfo
}): Promise<unknown> =>
  spec.record.append({
    threadId: spec.agentId,
    runId: spec.ids.nextRunId(),
    drafts: [
      {
        type: 'worktree-entered',
        path: spec.worktree.path,
        branch: spec.worktree.branch,
        ...(spec.worktree.base === undefined ? {} : { base: spec.worktree.base }),
        adopted: spec.worktree.adopted === true,
      },
    ],
  })
