import {
  currentContextEvents,
  isNoticeArrival,
  latestTldrPerAnchor,
  supersededEndingIds,
  type Event,
  type TldrFooter,
} from '@dltech/atlas-core'

import { redundantEndingIds } from './agent-answers'
import { saidWhileToolsWereOutstanding } from './assistant-entries'
import { contextLoadedWith, contextRuns } from './context-entries'
import { inOneBreath } from './entry-folds'
import type { TranscriptEntryFold } from './entry-builders'
import { createFragments, type FragmentCache } from './fragments'
import { withPodOomsGrouped } from './pod-oom-entry'
import { droppedShellEndingIds } from './shell-endings'
import { boundaryIdOf, withSummaryBoundaries } from './summary-placement'
import { attachmentsOf, toolRuns, type ToolRun } from '@dltech/atlas-tool-view'
import { EEntryKind, type TranscriptEntry } from './transcript-model'
import { turnsBySeq } from './turn-rows'
import type { TurnSpend } from './turn-spend'

function visibleEventsOf(events: readonly Event[]): Event[] {
  const landedShells = new Set<string>()
  return events.filter((event) => {
    if (event.type !== 'background-shell-ended' || event.notice === undefined) {
      return !isNoticeArrival(event)
    }
    if (landedShells.has(event.notice.id)) return false
    landedShells.add(event.notice.id)
    return true
  })
}

const withoutAdjacentWrittenLines = (entries: readonly TranscriptEntry[]): TranscriptEntry[] =>
  entries.filter(
    (entry, index) =>
      entry.kind !== EEntryKind.SummaryWritten ||
      entries[index - 1]?.key !== boundaryIdOf(entry.key),
  )

export function durableEntries(args: {
  events: readonly Event[]
  turns?: readonly TurnSpend[] | undefined
  pluginEntries?: readonly TranscriptEntryFold[] | undefined
  fragments?: FragmentCache | undefined
}): TranscriptEntry[] {
  const { events, moved } = withSummaryBoundaries(visibleEventsOf(args.events))
  const repeated = new Set([...redundantEndingIds(events), ...supersededEndingIds(events)])
  const dropped = droppedShellEndingIds({ events, repeated })
  const opened = new Map<string, ToolRun>(toolRuns(events).map((run) => [run.openedBy, run]))
  const steers = saidWhileToolsWereOutstanding(events)
  const { attached, folded } = contextLoadedWith(events)
  const currentContext = new Set(currentContextEvents(events).map((event) => event.id))
  const pinnedToCalls = new Set(
    [...attachmentsOf(events).values()].flatMap((attachments) =>
      attachments.map((attachment) => attachment.id),
    ),
  )
  const contextByAnchor = contextRuns({
    events,
    isHidden: (id) => folded.has(id) || pinnedToCalls.has(id),
    current: currentContext,
  })
  const turns = turnsBySeq({ events, turns: args.turns ?? [] })
  const pluginRows = new Map<string, TranscriptEntry>()
  for (const fold of args.pluginEntries ?? []) {
    for (const [id, entry] of fold(events)) pluginRows.set(id, entry)
  }
  const footers = new Map<number, TldrFooter>(
    latestTldrPerAnchor(events).map((footer): [number, TldrFooter] => [footer.throughSeq, footer]),
  )

  const fragmentOf = createFragments({
    ctx: {
      repeated,
      dropped,
      movedSummaries: moved,
      opened,
      contextByAnchor,
      steers,
      attached,
      pluginRows,
      footers,
      turns,
    },
    store: args.fragments ?? new WeakMap(),
  })

  const entries = withoutAdjacentWrittenLines(events.flatMap((event) => fragmentOf(event)))
  return inOneBreath(withPodOomsGrouped(entries))
}
