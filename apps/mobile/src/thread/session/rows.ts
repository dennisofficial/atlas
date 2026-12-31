import {
  isSessionWorking,
  isTurnRunning,
  isWakingSandbox,
  stagedPlacementOf,
  transcriptEventsOf,
  type SessionSnapshot,
} from '@dltech/atlas-client/stream'
import {
  assembleTranscript,
  failureDismissedForTail,
  latestRunFailure,
  liveSteps,
  overlayStepOf,
  persistedFailureOf,
  podStartFactsOf,
  shellCardsOf,
  spawnDockOf,
  spawnItemsOf,
  stabilisedBy,
  turnAnswerIdsOf,
  type DurableRunFailure,
  type ShellCardItem,
  type ShellCards,
  type SpawnDock,
  type SpawnItem,
  type StepFailure,
  type TranscriptEntry,
  type TranscriptFold,
} from '@dltech/atlas-client/transcript'
import type { Attachment, CallId } from '@dltech/atlas-core'
import { projectDirectoryOf } from '@dltech/atlas-core'

import { EMessageAuthor, ERowKind, rowsOf, type ThreadRow } from '../rows'
import { entryFolds, eventTypes } from './registered-plugins'

export type ThreadModel = {
  entries: readonly TranscriptEntry[]
  streaming: boolean
  failure: string | null
}

export type ThreadDurable = {
  entries: readonly TranscriptEntry[]
  directory: string
  durableFailure: DurableRunFailure | null
  persistedFailure: StepFailure | null
  failureDismissed: boolean
  atByEntry: ReadonlyMap<string, string>
  answerIds: ReadonlySet<string>
  spawns: readonly SpawnItem[]
  dock: SpawnDock
  shells: ShellCards
}

export type ThreadView = {
  rows: readonly ThreadRow[]
  answerIds: ReadonlySet<string>
  docked: readonly SpawnItem[]
  shells: readonly ShellCardItem[]
  working: boolean
  turnRunning: boolean
  waking: boolean
  streaming: boolean
  failure: string | null
  lastUserRowId: string | null
}

const stagedRowOf = (entry: {
  clientId: string
  text: string
  attachments: readonly Attachment[]
}): ThreadRow => ({
  kind: ERowKind.Message,
  id: entry.clientId,
  author: EMessageAuthor.You,
  at: undefined,
  text: entry.text,
  streaming: false,
  steer: false,
  attachments: [...entry.attachments],
  staged: true,
})

const stagedSplitOf = (args: {
  snapshot: Pick<SessionSnapshot, 'events' | 'status'>
  staged: readonly { clientId: string; text: string; attachments: readonly Attachment[] }[]
}) =>
  stagedPlacementOf({
    staged: args.staged,
    events: args.snapshot.events,
    working: isSessionWorking(args.snapshot.status),
  })

export const stagedRowsOf = (args: {
  snapshot: Pick<SessionSnapshot, 'events' | 'status'>
  staged: readonly { clientId: string; text: string; attachments: readonly Attachment[] }[]
}): ThreadRow[] => stagedSplitOf(args).transcript.map(stagedRowOf)

export type ThreadLog = Pick<SessionSnapshot, 'events' | 'foldable' | 'pending'>

export const durableThreadOf = (args: {
  snapshot: ThreadLog
  fold: TranscriptFold
}): ThreadDurable => {
  const { snapshot } = args
  const events = transcriptEventsOf(snapshot.events, eventTypes)
  const spawns = spawnItemsOf({
    events,
    lifecycle: transcriptEventsOf(snapshot.foldable, eventTypes),
    inbox: { pending: snapshot.pending, events: snapshot.events },
  })
  return {
    entries: args.fold({ events, pluginEntries: entryFolds }),
    directory: projectDirectoryOf({ events, launchDirectory: '' }),
    durableFailure: latestRunFailure(events),
    persistedFailure: persistedFailureOf(events),
    failureDismissed: failureDismissedForTail(events),
    atByEntry: new Map(snapshot.events.map((event) => [event.id, event.at])),
    answerIds: turnAnswerIdsOf(snapshot.events),
    spawns,
    dock: spawnDockOf({ items: spawns }),
    shells: shellCardsOf({
      events: snapshot.events.filter((event) => event.depth === 0),
      pending: snapshot.pending,
    }),
  }
}

export type ThreadDurableOf = (args: { snapshot: ThreadLog }) => ThreadDurable

export const createThreadDurable = (fold: TranscriptFold): ThreadDurableOf => {
  let last: { log: ThreadLog; durable: ThreadDurable } | undefined
  return (args) => {
    const { events, foldable, pending } = args.snapshot
    if (
      last !== undefined &&
      last.log.events === events &&
      last.log.foldable === foldable &&
      last.log.pending === pending
    ) {
      return last.durable
    }
    const durable = durableThreadOf({ snapshot: args.snapshot, fold })
    last = { log: { events, foldable, pending }, durable }
    return durable
  }
}

export const threadModelOf = (args: {
  durable: ThreadDurable
  overlay: SessionSnapshot['overlay']
  events: SessionSnapshot['events']
  toolOutputs: ReadonlyMap<CallId, string>
  working?: boolean | undefined
}): ThreadModel => {
  const model = assembleTranscript({
    durable: args.durable.entries,
    live: liveSteps({
      steps: overlayStepOf(args.overlay),
      events: transcriptEventsOf(args.events, eventTypes),
    }),
    directory: args.durable.directory,
    outputs: args.toolOutputs,
    working: args.working,
    durableFailure: args.durable.durableFailure,
    persistedFailure: args.durable.persistedFailure,
    failureDismissed: args.durable.failureDismissed,
  })
  return {
    entries: model.entries,
    streaming: model.streaming,
    failure: model.failure?.message ?? null,
  }
}

export const viewOf = (args: {
  durable: ThreadDurable
  model: ThreadModel
  snapshot: SessionSnapshot
  previous?: readonly ThreadRow[] | undefined
}): ThreadView => {
  const turnRunning = isTurnRunning(args.snapshot.status)
  const rows = stabilisedBy({
    previous: args.previous ?? [],
    next: rowsOf({
      entries: args.model.entries,
      working: turnRunning,
      pod: podStartFactsOf(args.snapshot.status),
      spawns: args.durable.spawns,
      landedIds: args.durable.dock.landedIds,
      shells: args.durable.shells,
      atOf: (id) => args.durable.atByEntry.get(id),
    }),
    keyOf: (row) => row.id,
  })
  const lastUser = rows.findLast(
    (row) => row.kind === ERowKind.Message && row.author === EMessageAuthor.You,
  )
  return {
    rows,
    answerIds: args.durable.answerIds,
    docked: args.durable.dock.docked,
    shells: args.durable.shells.docked,
    working: isSessionWorking(args.snapshot.status),
    turnRunning,
    waking: isWakingSandbox(args.snapshot.status),
    streaming: args.model.streaming,
    failure: args.model.failure,
    lastUserRowId: lastUser?.id ?? null,
  }
}
