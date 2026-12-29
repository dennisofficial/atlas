import {
  assembleTranscript,
  EEntryKind,
  EThinkingVisibility,
  eventIdOfEntryKey,
  type InFlightStep,
  type PrEventEntry,
  promptMarksOf,
  type PromptMark,
  type RevealGate,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'
import { isTeammateType, type CallId, type ResumePoint } from '@dltech/atlas-core'

import type { DurableTranscript } from './durable-transcript'
import { withInserted } from './transcript-agents'
import { textItemOf, type SessionNameOf } from './transcript-entry-item'
import type { TranscriptRow } from './transcript-item-types'
import { ENoticeAction, ENoticeTone, ETranscriptKind } from './transcript-kind'
import { prNoticeItemOf, type NoticeContext, type NoticeItem } from './transcript-notices'
import { rowsOfTools } from './transcript-tool-rows'

export { ENoticeAction, ENoticeTone, ETranscriptKind }
export type { NoticeContext, NoticeItem }
export { EToolFamily, type ToolCallItem } from './transcript-tools'
export { EEditBody, type EditBody } from './transcript-edit-body'
export type { ReportItem, SpawnItem } from './transcript-agents'
export { durableTranscriptOf, type DurableTranscript } from './durable-transcript'
export type { SessionNameOf } from './transcript-entry-item'
export type {
  RequestItem,
  RotationItem,
  SignInItem,
  TranscriptItem,
  TranscriptRow,
} from './transcript-item-types'

export type ThreadTranscriptView = {
  items: TranscriptRow[]
  streaming: boolean
  prompts: PromptMark[]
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
