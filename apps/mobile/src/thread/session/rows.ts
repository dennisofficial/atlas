import {
  isSessionWorking,
  isTurnRunning,
  isWakingSandbox,
  stagedPlacementOf,
  transcriptEventsOf,
  type SessionSnapshot,
} from '@dltech/atlas-client/stream'
import {
  deriveTranscript,
  overlayStepOf,
  podStartFactsOf,
  spawnDockOf,
  spawnItemsOf,
  stabilisedBy,
  type SpawnItem,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'

import { EMessageAuthor, ERowKind, rowsOf, type ThreadRow } from '../rows'
import { backgroundWaitOf, type BackgroundWait } from './background-wait'
import { entryFolds, eventTypes } from './registered-plugins'

export type ThreadModel = {
  entries: readonly TranscriptEntry[]
  streaming: boolean
  failure: string | null
}

export type ThreadView = {
  rows: readonly ThreadRow[]
  docked: readonly SpawnItem[]
  working: boolean
  turnRunning: boolean
  waking: boolean
  streaming: boolean
  failure: string | null
  lastUserRowId: string | null
  background: BackgroundWait | null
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
  snapshot: SessionSnapshot
  staged: readonly { clientId: string; text: string; attachments: readonly Attachment[] }[]
}) =>
  stagedPlacementOf({
    staged: args.staged,
    events: args.snapshot.events,
    working: isSessionWorking(args.snapshot.status),
  })

export const stagedRowsOf = (args: {
  snapshot: SessionSnapshot
  staged: readonly { clientId: string; text: string; attachments: readonly Attachment[] }[]
  now: number
}): ThreadRow[] => stagedSplitOf(args).transcript.map(stagedRowOf)

export const modelOf = (args: { snapshot: SessionSnapshot }): ThreadModel => {
  const model = deriveTranscript({
    events: transcriptEventsOf(args.snapshot.events, eventTypes),
    signals: [],
    steps: overlayStepOf(args.snapshot.overlay),
    pluginEntries: entryFolds,
  })
  return {
    entries: model.entries,
    streaming: model.streaming,
    failure: model.failure?.message ?? null,
  }
}

export const viewOf = (args: {
  model: ThreadModel
  snapshot: SessionSnapshot
  now: number
  previous?: readonly ThreadRow[] | undefined
}): ThreadView => {
  const turnRunning = isTurnRunning(args.snapshot.status)
  const atByEntry = new Map<string, string>(
    args.snapshot.events.map((event) => [event.id, event.at]),
  )
  const spawns = spawnItemsOf({
    events: transcriptEventsOf(args.snapshot.events, eventTypes),
    lifecycle: transcriptEventsOf(args.snapshot.foldable, eventTypes),
  })
  const dock = spawnDockOf({
    items: spawns,
    events: args.snapshot.events,
    lifecycle: args.snapshot.foldable,
  })
  const rows = stabilisedBy({
    previous: args.previous ?? [],
    next: rowsOf({
      entries: args.model.entries,
      working: turnRunning,
      now: args.now,
      pod: podStartFactsOf(args.snapshot.status),
      spawns,
      landedIds: dock.landedIds,
      atOf: (id) => atByEntry.get(id),
    }),
    keyOf: (row) => row.id,
  })
  const lastUser = rows.findLast(
    (row) => row.kind === ERowKind.Message && row.author === EMessageAuthor.You,
  )
  return {
    rows,
    docked: dock.docked,
    working: isSessionWorking(args.snapshot.status),
    turnRunning,
    waking: isWakingSandbox(args.snapshot.status),
    streaming: args.model.streaming,
    failure: args.model.failure,
    lastUserRowId: lastUser?.id ?? null,
    background: backgroundWaitOf({ snapshot: args.snapshot, turnRunning }),
  }
}
