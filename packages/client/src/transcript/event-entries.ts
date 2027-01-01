import {
  attachmentsOf as attachmentsOfSaid,
  consumedCommandSchema,
  EMessageOrigin,
  laneNameOf,
  podResizedLine,
  saidBy,
  type ConsumedCommand,
  type Event,
  type EventId,
} from '@dltech/atlas-core'

import { entriesOfAssistantEvent } from './assistant-entries'
import { NOTHING_ATTACHED, type AttachedContext } from './context-entries'
import { noticeEntriesOf } from './notice-entries'
import { podOomEntryOf } from './pod-oom-entry'
import { carriedWakeOf, sandboxWakeEntryOf } from './sandbox-wake-entry'
import { sessionArchivedEntryOf } from './session-archived-entry'
import type { ToolRun } from '@dltech/atlas-tool-view'
import {
  EAuthor,
  EEntryKind,
  toolsRanEntry,
  type SystemContextEntry,
  type TranscriptEntry,
} from './transcript-model'

const SUMMARY_WRITTEN_TEXT = 'Summary written here'

const agentSenderOf = (event: Event & { type: 'user-said' }): string =>
  laneNameOf({ origin: saidBy(event), sender: event.sender?.session }).phrase

const commandCache = new WeakMap<Event, ConsumedCommand | null>()

/** The transcript carries the record events a surface kept for a command, which the core event union cannot name. */
const carriedCommandOf = (event: Event): ConsumedCommand | null => {
  const held = commandCache.get(event)
  if (held !== undefined) return held
  const carried: { type: string; command?: unknown } = event
  const parsed =
    carried.type !== 'input-consumed' ? null : consumedCommandSchema.safeParse(carried.command)
  const value = parsed?.success ? parsed.data : null
  commandCache.set(event, value)
  return value
}

export function entriesOfEvent(args: {
  event: Event
  repeated: ReadonlySet<string>
  dropped: ReadonlySet<string>
  movedSummaries: ReadonlySet<EventId>
  opened: ReadonlyMap<string, ToolRun>
  contextByAnchor: ReadonlyMap<EventId, SystemContextEntry>
  steers: ReadonlySet<EventId>
  attached: ReadonlyMap<EventId, AttachedContext>
  pluginRows: ReadonlyMap<string, TranscriptEntry>
}): TranscriptEntry[] {
  const { event } = args
  if (args.repeated.has(event.id as string)) return []
  if (event.type === 'background-shell-ended' && args.dropped.has(event.id as string)) return []

  if (event.type === 'user-said' && saidBy(event) !== EMessageOrigin.Operator) {
    return [
      {
        kind: EEntryKind.AgentSaid,
        author: EAuthor.Model,
        key: event.id,
        text: event.text,
        sender: agentSenderOf(event),
        senderSessionId: event.sender?.session ?? null,
        attachments: attachmentsOfSaid(event),
      },
    ]
  }

  if (event.type === 'user-said') {
    return [
      {
        kind: EEntryKind.OperatorSaid,
        author: EAuthor.Operator,
        key: event.id,
        text: event.text,
        said: [event.text],
        steer: args.steers.has(event.id),
        skills: (args.attached.get(event.id) ?? NOTHING_ATTACHED).skills,
        files: (args.attached.get(event.id) ?? NOTHING_ATTACHED).files,
        attachments: attachmentsOfSaid(event),
        ...(event.clientId === undefined ? {} : { clientId: event.clientId }),
      },
    ]
  }

  const command = carriedCommandOf(event)
  if (command !== null) {
    return [
      {
        kind: EEntryKind.OperatorSaid,
        author: EAuthor.Operator,
        key: event.id,
        text: command.text,
        said: [command.text],
        steer: false,
        skills: [],
        files: [],
        attachments: [],
        command,
      },
    ]
  }

  const wake = carriedWakeOf(event)
  if (wake !== null) return [sandboxWakeEntryOf({ key: event.id, wake })]

  if (event.type === 'assistant-said') return entriesOfAssistantEvent(event)

  if (event.type === 'context-loaded') {
    const run = args.contextByAnchor.get(event.id)
    return run === undefined ? [] : [run]
  }

  if (event.type === 'nudge') {
    return [
      {
        kind: EEntryKind.SystemNotice,
        author: EAuthor.Model,
        key: event.id,
        text: 'nudge',
        content: event.text,
      },
    ]
  }

  if (event.type === 'pod-ran-out-of-memory') return [podOomEntryOf(event)]

  if (event.type === 'pod-resized') {
    return [
      {
        kind: EEntryKind.SystemNotice,
        author: EAuthor.Model,
        key: event.id,
        text: 'pod-resized',
        content: podResizedLine(event),
      },
    ]
  }

  if (event.type === 'session-archived') return [sessionArchivedEntryOf(event)]

  if (event.type === 'tool-called') {
    const run = args.opened.get(event.callId)
    return run === undefined ? [] : [toolsRanEntry(run)]
  }

  const pluginRow = args.pluginRows.get(event.id)
  if (pluginRow !== undefined) return [pluginRow]

  const notice = noticeEntriesOf(event)
  if (notice !== null) return notice

  if (event.type === 'history-compacted' && args.movedSummaries.has(event.id)) {
    return [
      {
        kind: EEntryKind.SummaryWritten,
        author: EAuthor.Model,
        key: event.id,
        text: SUMMARY_WRITTEN_TEXT,
      },
    ]
  }

  if (event.type === 'history-compacted') {
    return [
      {
        kind: EEntryKind.HistoryCompacted,
        author: EAuthor.Model,
        key: event.id,
        text: event.summary,
        compactedEntries: event.replaced,
        ...(event.auto === true ? { automatic: true } : {}),
      },
    ]
  }

  return []
}
