import {
  initialFailureMessage,
  foldableOf,
  initialSessionViewState,
  isCommandLogEvent,
  retainedOf,
  transcriptWithin,
  needsRebuild,
  rebuildEditSensitive,
  stepFailureMessage,
  stepPending,
  stepSessionViewWith,
  stepVisibility,
  visibleWithin,
  type PluginViewFold,
  type SessionViewState,
  type RecordEvent,
  type VisibilityState,
} from '@dltech/atlas-core'

import { EStreamCacheOutcome } from '@dltech/atlas-protocol'

import { clientViewKeyOf } from './session-view-key'
import { errorNameOf } from './error-name'
import { EMPTY_QUICK_STOP_STATE, stepQuickStop } from '../session/quick-stop-state'
import type { SessionLog, SessionLogSnapshot } from './session-log'
import type { SessionWindow } from './session-window'

type RefoldArgs = {
  log: SessionLog
  sessionId: string
  views: readonly PluginViewFold[]
  throughSeq: number
}

const refoldViewOf = async (args: RefoldArgs): Promise<SessionViewState | undefined> => {
  const cached = await args.log.readRange({
    sessionId: args.sessionId,
    fromSeq: 1,
    toSeq: args.throughSeq,
  })
  if (cached[0]?.seq !== 1 || cached.at(-1)?.seq !== args.throughSeq) return undefined
  return cached.reduce(
    (state, event) => stepSessionViewWith({ state, views: args.views, event }),
    initialSessionViewState,
  )
}

const baseViewOf = async (
  args: RefoldArgs & { saved: SessionLogSnapshot },
): Promise<SessionViewState | undefined> => {
  const view = args.saved.view
  if (view === undefined) return initialSessionViewState
  if (args.saved.viewKey === clientViewKeyOf(args.views)) return view
  return refoldViewOf({
    ...args,
    throughSeq: Math.max(args.saved.throughSeq, args.saved.foldedThrough ?? 0),
  })
}

type RestoreArgs = {
  log: SessionLog
  sessionId: string
  views?: readonly PluginViewFold[] | undefined
}

const windowOf = async (
  args: RestoreArgs & { saved: SessionLogSnapshot },
): Promise<SessionWindow | undefined> => {
  const { log, sessionId, saved } = args
  const views = args.views ?? []
  const base = await baseViewOf({ log, sessionId, views, throughSeq: saved.throughSeq, saved })
  if (base === undefined) return undefined
  const to = saved.cursor?.seq ?? saved.throughSeq
  const cached = await log.readRange({ sessionId, fromSeq: 1, toSeq: to })
  if (cached.length === 0 && saved.completeFrom <= to) return undefined
  const gap = cached.filter((event) => event.seq > saved.throughSeq)
  const unfolded = gap.filter((event) => event.seq > (saved.foldedThrough ?? 0))
  const visibility = unfolded.reduce(stepVisibility, saved.visibility)
  const pending = unfolded.reduce(stepPending, saved.pending)
  const folded = unfolded.reduce(
    (state, event) => stepSessionViewWith({ state, views, event }),
    base,
  )
  const events = transcriptWithin({ state: visibility, events: cached })
  const agentEvents = visibleWithin({ state: visibility, events: cached })
  const durable = retainedOf({
    events: [...(saved.durable ?? []), ...cached],
    before: events[0]?.seq ?? Number.POSITIVE_INFINITY,
  })
  const foldable = foldableOf({ visible: events, durable })
  const view =
    unfolded.some(needsRebuild) && events.length > 0
      ? rebuildEditSensitive({ state: folded, visibleTail: events, foldableTail: foldable })
      : folded
  const failureMessage = unfolded.reduce(
    stepFailureMessage,
    saved.failureMessage ?? initialFailureMessage,
  )
  const commandLog = [...(saved.commandLog ?? []), ...gap.filter(isCommandLogEvent)]
  return {
    events,
    agentEvents,
    visibility,
    pending,
    view,
    failureMessage,
    durable,
    foldable,
    commandLog,
    quickStops: gap.reduce(stepQuickStop, saved.quickStops ?? EMPTY_QUICK_STOP_STATE),
    cursor: saved.cursor,
    foldedThrough: saved.foldedThrough ?? 0,
  }
}

export type SessionLogRestore =
  | { outcome: EStreamCacheOutcome.Restored; window: SessionWindow; completeFrom: number }
  | {
      outcome: EStreamCacheOutcome.Empty | EStreamCacheOutcome.Unusable
      window: undefined
      completeFrom: undefined
    }
  | {
      outcome: EStreamCacheOutcome.Failed
      window: undefined
      completeFrom: undefined
      reason: string
    }

export const restoredWindowResultOf = async (args: RestoreArgs): Promise<SessionLogRestore> => {
  try {
    const saved = await args.log.loadSnapshot(args.sessionId)
    if (saved === undefined)
      return { outcome: EStreamCacheOutcome.Empty, window: undefined, completeFrom: undefined }
    if (saved.cursor === undefined)
      return { outcome: EStreamCacheOutcome.Unusable, window: undefined, completeFrom: undefined }
    const window = await windowOf({ ...args, saved })
    return window === undefined
      ? { outcome: EStreamCacheOutcome.Unusable, window: undefined, completeFrom: undefined }
      : { outcome: EStreamCacheOutcome.Restored, window, completeFrom: saved.completeFrom }
  } catch (error) {
    return {
      outcome: EStreamCacheOutcome.Failed,
      window: undefined,
      completeFrom: undefined,
      reason: errorNameOf(error),
    }
  }
}

export const restoredWindowOf = async (args: RestoreArgs): Promise<SessionWindow | undefined> =>
  (await restoredWindowResultOf(args)).window

export const olderVisibleOf = async (args: {
  log: SessionLog
  sessionId: string
  window: SessionWindow
  count: number
}): Promise<readonly RecordEvent[]> => {
  const { log, sessionId, window, count } = args
  const oldest = window.events[0]?.seq
  if (oldest === undefined) return []
  const older = await log
    .readBefore({ sessionId, seq: oldest, count })
    .catch(() => [] as readonly RecordEvent[])
  return transcriptWithin({ state: window.visibility, events: older })
}

export const cachedBelowOf = async (args: {
  log: SessionLog
  sessionId: string
  toSeq: number
  visibility: VisibilityState
}): Promise<readonly RecordEvent[]> => {
  if (args.toSeq < 1) return []
  const cached = await args.log
    .readRange({ sessionId: args.sessionId, fromSeq: 1, toSeq: args.toSeq })
    .catch(() => [] as readonly RecordEvent[])
  return transcriptWithin({ state: args.visibility, events: cached })
}
