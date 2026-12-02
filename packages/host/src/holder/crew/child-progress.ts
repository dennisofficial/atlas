import {
  EAgentStatus,
  activeWorktreeOf,
  attachmentsOf,
  filesChangedOf,
  type AssistantPart,
  type Attachment,
  type Event,
  type EventOfType,
  type FilesChanged,
  type RunFailure,
  type ThreadId,
  type RecordEvent,
} from '@dltech/atlas-core'
import { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'
import type {
  SubagentSnapshot,
  SubagentWorktree,
  WorktreeEntryInfo,
} from '@dltech/atlas-plugin-sdk'

export type Progress = {
  turns: number
  toolCalls: number
  prose: string
  lastTool: string | undefined
  attachments: readonly Attachment[]
  filesChanged: FilesChanged | null
}

const spokenText = (parts: readonly AssistantPart[]): string =>
  parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
    .trim()

const answerOf = (
  event: EventOfType<'assistant-said'>,
): { prose: string; attachments: readonly Attachment[] } | undefined => {
  const prose = spokenText(event.parts)
  if (prose === '') return undefined
  return { prose, attachments: attachmentsOf(event) }
}

const patchOf = (event: RecordEvent): string | undefined => {
  if (event.type !== 'tool-result') return undefined
  const output = event.output
  if (typeof output !== 'object' || output === null || !('diff' in output)) return undefined
  const { diff } = output
  return typeof diff === 'string' ? diff : undefined
}

export const progressOf = (args: {
  events: readonly RecordEvent[]
  lastAssistant?: EventOfType<'assistant-said'> | undefined
}): Progress => {
  let turns = 0
  let toolCalls = 0
  let prose = ''
  let lastTool: string | undefined
  let attachments: readonly Attachment[] = []
  const patches: string[] = []
  for (const event of args.events) {
    if (event.type === 'tool-called') {
      toolCalls += 1
      lastTool = event.name
      continue
    }
    const patch = patchOf(event)
    if (patch !== undefined) {
      patches.push(patch)
      continue
    }
    if (event.type !== 'assistant-said') continue
    turns += 1
    const answer = answerOf(event)
    if (answer === undefined) continue
    prose = answer.prose
    attachments = answer.attachments
  }
  const stored = args.lastAssistant === undefined ? undefined : answerOf(args.lastAssistant)
  if (stored !== undefined) {
    prose = stored.prose
    attachments = stored.attachments
  }
  return { turns, toolCalls, prose, lastTool, attachments, filesChanged: filesChangedOf(patches) }
}

export const statusOf = (outcome: TurnOutcome): EAgentStatus => {
  switch (outcome.status) {
    case ETurnStatus.Failed:
      return EAgentStatus.Failed
    case ETurnStatus.Interrupted:
      return EAgentStatus.Stopped
    case ETurnStatus.Paused:
      return EAgentStatus.Blocked
    case ETurnStatus.HandoffPaused:
      return EAgentStatus.Paused
    case ETurnStatus.WaitingForModel:
      return EAgentStatus.WaitingForModel
    default:
      return EAgentStatus.Finished
  }
}

export const failureOf = (outcome: TurnOutcome): string | undefined =>
  outcome.status === ETurnStatus.Failed ? outcome.message : undefined

export const runFailureOf = (outcome: TurnOutcome): RunFailure | undefined =>
  outcome.status === ETurnStatus.Failed ? outcome.failure : undefined

export const recordedFailureOf = (events: readonly RecordEvent[]): RunFailure | undefined => {
  let started = false
  let failure: RunFailure | undefined
  for (const event of events) {
    if (event.type === 'turn-started' || event.type === 'user-said') {
      started = true
      failure = undefined
      continue
    }
    if (started && event.type === 'run-failed') failure = event.failure
  }
  return failure
}

export const activeWorktreeSnapshotOf = (args: {
  events: readonly Event[]
  spawned: WorktreeEntryInfo | undefined
}): SubagentWorktree | undefined => {
  const active = activeWorktreeOf(args.events)
  if (active !== undefined) return { path: active.path, branch: active.branch }
  if (args.spawned === undefined) return undefined
  return { path: args.spawned.path, branch: args.spawned.branch }
}

type SpawnedWorktreeDraft = {
  path: string
  branch: string
  base?: string | undefined
  adopted?: boolean | undefined
}

export const worktreeDraftOf = (entry: WorktreeEntryInfo): SpawnedWorktreeDraft => ({
  path: entry.path,
  branch: entry.branch,
  ...(entry.base === undefined ? {} : { base: entry.base }),
  ...(entry.adopted === undefined ? {} : { adopted: entry.adopted }),
})

export const snapshotOf = (args: {
  agentId: ThreadId
  agentType: string
  intent: string
  startedAt: string
  events: readonly RecordEvent[]
  status: EAgentStatus
  endedAt: string | undefined
  worktree: SubagentWorktree | undefined
}): SubagentSnapshot => {
  const progress = progressOf({ events: args.events })
  return {
    agentId: args.agentId,
    agentType: args.agentType,
    intent: args.intent,
    status: args.status,
    turns: progress.turns,
    toolCalls: progress.toolCalls,
    startedAt: args.startedAt,
    ...(args.endedAt === undefined ? {} : { endedAt: args.endedAt }),
    ...(progress.prose === '' ? {} : { prose: progress.prose }),
    ...(progress.lastTool === undefined ? {} : { lastTool: progress.lastTool }),
    ...(args.worktree === undefined ? {} : { worktree: args.worktree }),
  }
}
