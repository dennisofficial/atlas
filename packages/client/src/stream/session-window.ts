import {
  chainHash,
  EMPTY_PENDING,
  EMPTY_VISIBILITY,
  initialFailureMessage,
  foldableOf,
  initialSessionViewState,
  isCommandLogEvent,
  retainedOf,
  transcriptWithin,
  visibleWithin,
  needsRebuild,
  rebuildEditSensitive,
  stepFailureMessage,
  stepPending,
  stepSessionViewWith,
  stepVisibility,
  recordEventSchema,
  eventRetentionOf,
  ERetention,
  type FailureMessageState,
  type PendingInputsState,
  type PluginViewFold,
  type SessionViewState,
  type RecordEvent,
  type VisibilityState,
} from '@dltech/atlas-core'
import type { z, ZodError } from 'zod'

import {
  EMPTY_QUICK_STOP_STATE,
  stepQuickStop,
  type QuickStopState,
} from '../session/quick-stop-state'

export const OLDER_PAGE = 200

export type SessionCursor = { seq: number; hash: string }

export type SessionWindow = {
  events: RecordEvent[]
  agentEvents: RecordEvent[]
  visibility: VisibilityState
  pending: PendingInputsState
  view: SessionViewState
  failureMessage: FailureMessageState
  durable: readonly RecordEvent[]
  foldable: readonly RecordEvent[]
  commandLog: readonly RecordEvent[]
  quickStops: QuickStopState
  cursor: SessionCursor | undefined
  foldedThrough: number
}

export type EventsPage = {
  events: readonly unknown[]
  head: SessionCursor
  cursor?: SessionCursor | undefined
}

export const EMPTY_WINDOW: SessionWindow = {
  events: [],
  agentEvents: [],
  visibility: EMPTY_VISIBILITY,
  pending: EMPTY_PENDING,
  view: initialSessionViewState,
  failureMessage: initialFailureMessage,
  durable: [],
  foldable: [],
  commandLog: [],
  quickStops: EMPTY_QUICK_STOP_STATE,
  cursor: undefined,
  foldedThrough: 0,
}

export const resetWindow = (): SessionWindow => EMPTY_WINDOW

const wireHashOf = (raw: unknown): string => chainHash(raw as RecordEvent)

type Parsed = { event: RecordEvent; raw: unknown }

type Seen = { seq: number; raw: unknown }

export type PageOutcome = {
  window: SessionWindow
  fresh: readonly RecordEvent[]
  skipped: number
  issue: string | undefined
}

const seqOfRaw = (raw: unknown): number | undefined => {
  if (typeof raw !== 'object' || raw === null || !('seq' in raw)) return undefined
  return typeof raw.seq === 'number' ? raw.seq : undefined
}

const issueOf = (error: ZodError): string => {
  const issue = error.issues[0]
  if (issue === undefined) return 'unreadable event'
  return `${issue.path.join('.') || '(root)'}: ${issue.message}`
}

const readPage = (args: {
  raw: readonly unknown[]
  after: number
  eventSchema: z.ZodType<RecordEvent>
}): { fresh: Parsed[]; last: Seen | undefined; skipped: number; issue: string | undefined } => {
  const fresh: Parsed[] = []
  let last: Seen | undefined
  let skipped = 0
  let issue: string | undefined
  let floor = args.after
  for (const raw of args.raw) {
    const parsed = args.eventSchema.safeParse(raw)
    const seq = parsed.success ? parsed.data.seq : seqOfRaw(raw)
    if (seq === undefined || seq <= floor) continue
    floor = seq
    last = { seq, raw }
    if (parsed.success) fresh.push({ event: parsed.data, raw })
    else {
      skipped += 1
      issue ??= issueOf(parsed.error)
    }
  }
  return { fresh, last, skipped, issue }
}

const RETENTION_SENSITIVE: ReadonlySet<string> = new Set([
  'run-failed',
  'run-failure-dismissed',
  'agent-ended',
])

const durableAfterPage = (args: {
  window: SessionWindow
  events: readonly RecordEvent[]
  before: number
  full: boolean
}): readonly RecordEvent[] => {
  if (args.full) {
    return retainedOf({
      events: [...args.window.durable, ...args.window.events, ...args.events],
      before: args.before,
    })
  }
  const added = args.events.filter(
    (event) => event.seq >= args.before && eventRetentionOf(event) !== ERetention.None,
  )
  return added.length === 0 ? args.window.durable : [...args.window.durable, ...added]
}

const transcriptEventsOf = (args: {
  window: SessionWindow
  events: readonly RecordEvent[]
  visibility: VisibilityState
  changed: boolean
}): RecordEvent[] => {
  if (!args.changed) {
    return [
      ...args.window.events,
      ...transcriptWithin({ state: args.visibility, events: args.events }),
    ]
  }
  return transcriptWithin({
    state: args.visibility,
    events: [...args.window.events, ...args.events],
  })
}

const agentEventsOf = (args: {
  window: SessionWindow
  events: readonly RecordEvent[]
  visibility: VisibilityState
  changed: boolean
}): RecordEvent[] => {
  if (!args.changed) {
    return [
      ...args.window.agentEvents,
      ...visibleWithin({ state: args.visibility, events: args.events }),
    ]
  }
  return visibleWithin({
    state: args.visibility,
    events: [...args.window.agentEvents, ...args.events],
  })
}

export const withOlderEvents = (args: {
  window: SessionWindow
  events: readonly RecordEvent[]
}): SessionWindow => {
  if (args.events.length === 0) return args.window
  const bySeq = new Map<number, RecordEvent>()
  for (const event of args.events) bySeq.set(event.seq, event)
  for (const event of args.window.events) bySeq.set(event.seq, event)
  const events = [...bySeq.values()].sort((left, right) => left.seq - right.seq)
  const agentEvents = visibleWithin({ state: args.window.visibility, events })
  return {
    ...args.window,
    events,
    agentEvents,
    foldable: foldableOf({ visible: agentEvents, durable: args.window.durable }),
  }
}

const cursorAfter = (args: { page: EventsPage; last: Seen }): SessionCursor =>
  args.page.cursor ??
  (args.last.seq === args.page.head.seq
    ? args.page.head
    : { seq: args.last.seq, hash: wireHashOf(args.last.raw) })

export const applyPageOutcome = (args: {
  window: SessionWindow
  page: EventsPage
  eventSchema?: z.ZodType<RecordEvent> | undefined
  views?: readonly PluginViewFold[] | undefined
}): PageOutcome => {
  const { window, page } = args
  const views = args.views ?? []
  const { fresh, last, skipped, issue } = readPage({
    raw: page.events,
    after: window.cursor?.seq ?? 0,
    eventSchema: args.eventSchema ?? recordEventSchema,
  })
  if (last === undefined) {
    return {
      window: { ...window, cursor: window.cursor ?? page.cursor ?? page.head },
      fresh: [],
      skipped,
      issue,
    }
  }
  const events = fresh.map(({ event }) => event)
  const unfolded = events.filter((event) => event.seq > window.foldedThrough)
  const visibility = unfolded.reduce(
    (state, event) => stepVisibility(state, event),
    window.visibility,
  )
  const pending = unfolded.reduce((state, event) => stepPending(state, event), window.pending)
  const folded = unfolded.reduce(
    (state, event) => stepSessionViewWith({ state, views, event }),
    window.view,
  )
  const failureMessage = unfolded.reduce(stepFailureMessage, window.failureMessage)
  const changed = visibility !== window.visibility
  const transcript = transcriptEventsOf({ window, events, visibility, changed })
  const agentEvents = agentEventsOf({ window, events, visibility, changed })
  const before = agentEvents[0]?.seq ?? last.seq + 1
  const durable = durableAfterPage({
    window,
    events,
    before,
    full:
      window.events.length === 0 ||
      changed ||
      before > 1 ||
      events.some((event) => RETENTION_SENSITIVE.has(event.type)),
  })
  const foldable = foldableOf({ visible: agentEvents, durable })
  return {
    window: {
      events: transcript,
      agentEvents,
      visibility,
      pending,
      view: unfolded.some(needsRebuild)
        ? rebuildEditSensitive({
            state: folded,
            visibleTail: agentEvents,
            foldableTail: foldable,
          })
        : folded,
      failureMessage,
      durable,
      foldable,
      commandLog: [...window.commandLog, ...events.filter(isCommandLogEvent)],
      quickStops: events.reduce(stepQuickStop, window.quickStops),
      cursor: cursorAfter({ page, last }),
      foldedThrough: window.foldedThrough,
    },
    fresh: events,
    skipped,
    issue,
  }
}

export const applyPage = (args: {
  window: SessionWindow
  page: EventsPage
  eventSchema?: z.ZodType<RecordEvent> | undefined
}): SessionWindow => applyPageOutcome(args).window
