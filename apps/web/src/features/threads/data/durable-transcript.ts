import {
  durableEntries,
  withSummaryBoundaries,
  type SessionInbox,
  type TranscriptEntry,
  type TranscriptEntryFold,
  type TranscriptFold,
} from '@dltech/atlas-client/transcript'
import {
  diagramRepairsByMessage,
  projectDirectoryOf,
  type DiagramRepairsByMessage,
  type Event,
} from '@dltech/atlas-core'

import { reportItemsOf, spawnItemsOf, type ReportItem, type SpawnItem } from './transcript-agents'

export type DurableTranscript = {
  entries: readonly TranscriptEntry[]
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
  inbox?: SessionInbox | undefined
  pluginEntries?: readonly TranscriptEntryFold[] | undefined
  fold?: TranscriptFold | undefined
}): DurableTranscript => ({
  entries:
    args.fold?.({ events: args.events, pluginEntries: args.pluginEntries }) ??
    durableEntries({ events: args.events, pluginEntries: args.pluginEntries }),
  directory: projectDirectoryOf({ events: args.events, launchDirectory: '' }),
  stamps: new Map(
    withSummaryBoundaries(args.events).events.map((event) => [event.id as string, event.at]),
  ),
  spawns: spawnItemsOf({ events: args.events, lifecycle: args.lifecycle, inbox: args.inbox }),
  reports: [...reportItemsOf(args.events).values()],
  fast: fastEventsOf(args.events),
  repairs: diagramRepairsByMessage(args.events),
})
