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
import { withFleetReleases } from './fleet-release'
import type { TranscriptEntryFold } from './entry-builders'
import { createFragments, type FragmentCache } from './fragments'
import { withPodOomsGrouped } from './pod-oom-entry'
import { droppedShellEndingIds } from './shell-endings'
import { summariesAtTarget } from './summary-placement'
import { attachmentsOf } from './tool-attachments'
import { toolRuns, type ToolRun } from './tool-runs'
import type { TranscriptEntry } from './transcript-model'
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

export function durableEntries(args: {
  events: readonly Event[]
  turns?: readonly TurnSpend[] | undefined
  pluginEntries?: readonly TranscriptEntryFold[] | undefined
  fragments?: FragmentCache | undefined
}): TranscriptEntry[] {
  const events = summariesAtTarget(visibleEventsOf(args.events))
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

  return inOneBreath(
    withPodOomsGrouped(withFleetReleases(events).flatMap((event) => fragmentOf(event))),
  )
}
