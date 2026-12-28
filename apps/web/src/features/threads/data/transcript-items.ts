import {
  assembleTranscript,
  type BrowserGroup,
  browserSegmentsOf,
  durableEntries,
  EEntryKind,
  EThinkingVisibility,
  eventIdOfEntryKey,
  type InFlightStep,
  type OperatorRequestState,
  type OperatorSaidEntry,
  type PrEventEntry,
  promptMarksOf,
  type PromptMark,
  type RevealGate,
  type ToolCall,
  type TranscriptEntry,
  type TranscriptFold,
  summariesAtTarget,
  type TranscriptEntryFold,
} from '@dltech/atlas-client/transcript'
import {
  applyDiagramRepairs,
  diagramRepairsByMessage,
  isTeammateType,
  projectDirectoryOf,
  repairsForMessage,
  type Attachment,
  type CallId,
  type ConsumedCommand,
  type DiagramRepairsByMessage,
  type Event,
  type ResumePoint,
} from '@dltech/atlas-core'

import {
  claimSpawn,
  reportItemsOf,
  spawnItemsOf,
  withInserted,
  type ReportItem,
  type SpawnItem,
} from './transcript-agents'
import { ENoticeAction, ENoticeTone, ETranscriptKind } from './transcript-kind'
import {
  noticeItemOf,
  prNoticeItemOf,
  type NoticeContext,
  type NoticeItem,
} from './transcript-notices'
import { toolCallItemsOf, type ToolCallItem } from './transcript-tools'

export { ENoticeAction, ENoticeTone, ETranscriptKind }
export type { NoticeContext, NoticeItem }
export { EToolFamily, type ToolCallItem } from './transcript-tools'
export { EEditBody, type EditBody } from './transcript-edit-body'
export type { ReportItem, SpawnItem } from './transcript-agents'

type Timed = { at?: string | undefined }

export type TranscriptItem = Timed &
  (
    | {
        kind: ETranscriptKind.User
        id: string
        text: string
        steer?: true
        attachments?: readonly Attachment[]
        command?: ConsumedCommand | undefined
        clientId?: string | undefined
      }
    | {
        kind: ETranscriptKind.Agent
        id: string
        text: string
        streaming: boolean
        fast?: true
        stopped?: true
        resume?: ResumePoint | null
        sender?: string
        attachments?: readonly Attachment[]
      }
    | {
        kind: ETranscriptKind.Thought
        id: string
        text: string
        streaming: boolean
        heldOpen: boolean
        stopped?: true
        resume?: ResumePoint | null
      }
    | { kind: ETranscriptKind.Tools; id: string; calls: ToolCallItem[] }
    | { kind: ETranscriptKind.Browser; id: string; group: BrowserGroup }
    | SignInItem
    | RequestItem
    | RotationItem
    | NoticeItem
  )

export type SignInItem = {
  kind: ETranscriptKind.SignIn
  id: string
  text: string
  subject: string
  title: string
  sessionId: string
  url: string
  result?: 'connected' | 'failed' | undefined
  reason?: string | undefined
}

export type RotationItem = {
  kind: ETranscriptKind.Rotation
  id: string
  text: string
  handoff: string
  instructions?: string | undefined
}

export type RequestItem = {
  kind: ETranscriptKind.Request
  id: string
  text: string
  callId: string
  prompt: string
  state: OperatorRequestState
  shellId?: string | undefined
  path?: string | undefined
  bytes?: number | undefined
  reason?: string | undefined
}

export type TranscriptRow = TranscriptItem | SpawnItem | ReportItem

export type ThreadTranscriptView = {
  items: TranscriptRow[]
  streaming: boolean
  prompts: PromptMark[]
}

function userItemOf(entry: OperatorSaidEntry): TranscriptItem | null {
  if (entry.attachments.length === 0 && entry.text.trim().length === 0) return null
  return {
    kind: ETranscriptKind.User,
    id: entry.key,
    text: entry.text,
    ...(entry.steer ? { steer: true as const } : {}),
    ...(entry.attachments.length === 0 ? {} : { attachments: entry.attachments }),
    ...(entry.command === undefined ? {} : { command: entry.command }),
    ...(entry.clientId === undefined ? {} : { clientId: entry.clientId }),
  }
}

function textItemOf(args: {
  entry: TranscriptEntry
  fastEvents: ReadonlySet<string>
  repairs: DiagramRepairsByMessage
  sessionNameOf?: SessionNameOf | undefined
}): TranscriptItem | null {
  const { entry, fastEvents } = args
  switch (entry.kind) {
    case EEntryKind.OperatorSaid:
      return userItemOf(entry)
    case EEntryKind.AgentSaid:
      return {
        kind: ETranscriptKind.Agent,
        id: entry.key,
        text: entry.text,
        streaming: false,
        sender: senderLabelOf({ entry, sessionNameOf: args.sessionNameOf }),
        ...(entry.attachments.length === 0 ? {} : { attachments: entry.attachments }),
      }
    case EEntryKind.ModelSaid: {
      const attachments = entry.attachments ?? []
      if (entry.muted || (entry.text.trim().length === 0 && attachments.length === 0)) return null
      return {
        kind: ETranscriptKind.Agent,
        id: entry.key,
        text: applyDiagramRepairs({
          text: entry.text,
          repairs: repairsForMessage({
            byMessage: args.repairs,
            messageId: eventIdOfEntryKey(entry.key),
          }),
        }),
        streaming: entry.streaming,
        ...(fastEvents.has(eventIdOfEntryKey(entry.key)) ? { fast: true as const } : {}),
        ...(entry.stopped === true ? { stopped: true as const } : {}),
        ...(attachments.length === 0 ? {} : { attachments }),
      }
    }
    case EEntryKind.SignIn:
      return {
        kind: ETranscriptKind.SignIn,
        id: entry.key,
        text: entry.text,
        subject: entry.subject,
        title: entry.title,
        sessionId: entry.sessionId,
        url: entry.url,
        ...(entry.result === undefined ? {} : { result: entry.result }),
        ...(entry.reason === undefined ? {} : { reason: entry.reason }),
      }
    case EEntryKind.OperatorRequest:
      return {
        kind: ETranscriptKind.Request,
        id: entry.key,
        text: entry.text,
        callId: entry.callId,
        prompt: entry.prompt,
        state: entry.state,
        ...(entry.shellId === undefined ? {} : { shellId: entry.shellId }),
        ...(entry.path === undefined ? {} : { path: entry.path }),
        ...(entry.bytes === undefined ? {} : { bytes: entry.bytes }),
        ...(entry.reason === undefined ? {} : { reason: entry.reason }),
      }
    case EEntryKind.Rotated:
      return {
        kind: ETranscriptKind.Rotation,
        id: entry.key,
        text: entry.text,
        handoff: entry.handoff,
        ...(entry.instructions === undefined ? {} : { instructions: entry.instructions }),
      }
    case EEntryKind.ModelThought:
      return entry.text.trim().length === 0
        ? null
        : {
            kind: ETranscriptKind.Thought,
            id: entry.key,
            text: entry.text,
            streaming: entry.streaming,
            heldOpen: entry.heldOpen,
            ...(entry.stopped === true ? { stopped: true as const } : {}),
          }
    default:
      return noticeItemOf(entry)
  }
}

type Segment = { calls: ToolCall[] } | { spawn: SpawnItem }

function segmentsOf(args: { calls: readonly ToolCall[]; pool: Map<string, SpawnItem> }): Segment[] {
  const segments: Segment[] = []
  for (const call of args.calls) {
    const spawn = claimSpawn({ call, pool: args.pool })
    const last = segments.at(-1)
    if (spawn !== undefined) segments.push({ spawn })
    else if (last !== undefined && 'calls' in last) last.calls.push(call)
    else segments.push({ calls: [call] })
  }
  return segments
}

function rowsOfTools(args: {
  key: string
  calls: readonly ToolCall[]
  pool: Map<string, SpawnItem>
  active: boolean
  openTaskCallIds: ReadonlySet<string> | undefined
}): TranscriptRow[] {
  const rows: TranscriptRow[] = []
  let position = 0
  browserSegmentsOf(args.calls, { active: args.active }).forEach((segment) => {
    if (segment.kind === 'browser') {
      const first = args.calls.find((call) => call.callId === segment.group.key)
      rows.push({
        kind: ETranscriptKind.Browser,
        id: segment.group.key,
        group: segment.group,
        ...(first?.at === undefined || first.at === null ? {} : { at: first.at }),
      })
      position += 1
      return
    }
    segmentsOf({ calls: segment.calls, pool: args.pool }).forEach((found) => {
      if ('spawn' in found) {
        rows.push(found.spawn)
        position += 1
        return
      }
      rows.push({
        kind: ETranscriptKind.Tools,
        id: position === 0 ? args.key : `${args.key}#${position}`,
        calls: toolCallItemsOf({ calls: found.calls, openTaskCallIds: args.openTaskCallIds }),
      })
      position += 1
    })
  })
  return rows
}

function stamped(args: { row: TranscriptRow; at: string | undefined }): TranscriptRow {
  return args.at === undefined || args.row.at !== undefined
    ? args.row
    : { ...args.row, at: args.at }
}

function atOf(args: {
  row: TranscriptRow
  stamps: ReadonlyMap<string, string>
}): string | undefined {
  const { row } = args
  if (row.kind === ETranscriptKind.Tools) return row.calls[0]?.at
  return args.stamps.get(eventIdOfEntryKey(row.id))
}

export type DurableTranscript = {
  entries: readonly TranscriptEntry[]
  /** The directory the session last stood in, folded from the log, '' when it never says. */
  directory: string
  stamps: ReadonlyMap<string, string>
  spawns: SpawnItem[]
  reports: ReportItem[]
  fast: ReadonlySet<string>
  repairs: DiagramRepairsByMessage
}

const fastEventsOf = (events: readonly Event[]): ReadonlySet<string> =>
  new Set(
    events.flatMap((event) =>
      event.type === 'assistant-said' && event.fast === true ? [event.id as string] : [],
    ),
  )

export const durableTranscriptOf = (args: {
  events: readonly Event[]
  lifecycle?: readonly Event[] | undefined
  pluginEntries?: readonly TranscriptEntryFold[] | undefined
  fold?: TranscriptFold | undefined
}): DurableTranscript => ({
  entries:
    args.fold?.({ events: args.events, pluginEntries: args.pluginEntries }) ??
    durableEntries({ events: args.events, pluginEntries: args.pluginEntries }),
  directory: projectDirectoryOf({ events: args.events, launchDirectory: '' }),
  stamps: new Map(summariesAtTarget(args.events).map((event) => [event.id as string, event.at])),
  spawns: spawnItemsOf({ events: args.events, lifecycle: args.lifecycle }),
  reports: [...reportItemsOf(args.events).values()],
  fast: fastEventsOf(args.events),
  repairs: diagramRepairsByMessage(args.events),
})

function prRunAt(args: { entries: readonly TranscriptEntry[]; index: number }): PrEventEntry[] {
  const first = args.entries[args.index]
  if (first === undefined || first.kind !== EEntryKind.PrEvent) return []
  const run: PrEventEntry[] = [first]
  for (const next of args.entries.slice(args.index + 1)) {
    const sameChain =
      next.kind === EEntryKind.PrEvent &&
      next.repo === first.repo &&
      next.prNumber === first.prNumber
    if (!sameChain) break
    run.push(next)
  }
  return run
}

export type SessionNameOf = (sessionId: string) => string | undefined

const senderLabelOf = (args: {
  entry: Extract<TranscriptEntry, { kind: EEntryKind.AgentSaid }>
  sessionNameOf: SessionNameOf | undefined
}): string => {
  const sessionId = args.entry.senderSessionId
  if (sessionId === null) return `From ${args.entry.sender}`
  const name = args.sessionNameOf?.(sessionId)?.trim()
  return name === undefined || name === '' ? 'From another session' : `From ${name}`
}

const withResumePoint = (args: {
  items: readonly TranscriptRow[]
  resume?: ResumePoint | null | undefined
}): TranscriptRow[] => {
  if (args.resume === undefined || args.resume === null) return [...args.items]
  const index = args.items.findLastIndex(
    (item) =>
      (item.kind === ETranscriptKind.Agent || item.kind === ETranscriptKind.Thought) &&
      item.stopped === true,
  )
  if (index < 0) return [...args.items]
  return args.items.map((item, position) => {
    if (position !== index) return item
    if (item.kind !== ETranscriptKind.Agent && item.kind !== ETranscriptKind.Thought) return item
    return { ...item, resume: args.resume ?? null }
  })
}

export function transcriptViewOf(args: {
  durable: DurableTranscript
  live: readonly InFlightStep[]
  outputs?: ReadonlyMap<CallId, string>
  openTaskCallIds?: ReadonlySet<string> | undefined
  claimSpawns?: boolean
  reveal?: RevealGate | null
  thinking?: EThinkingVisibility
  sessionNameOf?: SessionNameOf | undefined
  resume?: ResumePoint | null | undefined
  activeBrowser?: boolean | undefined
}): ThreadTranscriptView {
  const model = assembleTranscript({
    durable: args.durable.entries,
    live: args.live,
    directory: args.durable.directory,
    outputs: args.outputs,
    thinking: args.thinking ?? EThinkingVisibility.Stream,
    ...(args.reveal === undefined ? {} : { reveal: args.reveal }),
  })
  const { stamps, fast: fastEvents, repairs } = args.durable
  const pool = new Map(
    args.claimSpawns === false
      ? args.durable.spawns
          .filter((spawn) => isTeammateType(spawn.agentType))
          .map((spawn) => [spawn.agentId, spawn])
      : args.durable.spawns.map((spawn) => [spawn.agentId, spawn]),
  )
  const rows: TranscriptRow[] = []
  let index = 0
  while (index < model.entries.length) {
    const entry = model.entries[index]
    if (entry === undefined) break
    const run = prRunAt({ entries: model.entries, index })
    index += Math.max(run.length, 1)
    const found =
      entry.kind === EEntryKind.ToolsRan
        ? rowsOfTools({
            key: entry.key,
            calls: entry.run.calls,
            openTaskCallIds: args.openTaskCallIds,
            pool,
            active: args.activeBrowser ?? true,
          })
        : [
            run.length > 0
              ? prNoticeItemOf(run)
              : textItemOf({ entry, fastEvents, repairs, sessionNameOf: args.sessionNameOf }),
          ].flatMap((item) => (item === null ? [] : [item]))
    for (const row of found) rows.push(stamped({ row, at: atOf({ row, stamps }) }))
  }
  const latestWakeId = rows.findLast(
    (row): row is NoticeItem => row.kind === ETranscriptKind.Notice && row.wake !== undefined,
  )?.id
  const withLatestWake = rows.map((row) =>
    row.kind === ETranscriptKind.Notice && row.id === latestWakeId
      ? { ...row, wakeLatest: true }
      : row,
  )
  return {
    items: withResumePoint({
      items: withInserted({
        items: withLatestWake,
        inserted: [...pool.values(), ...args.durable.reports],
      }),
      resume: args.resume,
    }),
    streaming: model.streaming,
    prompts: promptMarksOf(model.entries),
  }
}

export const isTextStreaming = (items: readonly TranscriptRow[]): boolean =>
  items.some((item) => item.kind === ETranscriptKind.Agent && item.streaming)
