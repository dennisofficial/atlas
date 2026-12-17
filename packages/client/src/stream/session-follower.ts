import { visibleWithin, type PluginViewFold, type RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'
import { isSetupOutputCallId, type StreamServerMessage } from '@dltech/atlas-protocol'

import { EStreamConnectionState } from './connection-machine'
import { EMPTY_FRAME_FACTS, retryDeadlineMsOf } from './derived-session-view'
import { createFollowerBackfill } from './follower-backfill'
import { createFollowerFrames } from './follower-frames'
import { hydrateFollower, type FollowerHydration } from './follower-hydrate'
import { createOlderLoader } from './follower-older'
import { createFollowerRender } from './follower-render'
import { ESessionConnection, type FollowedState, type SessionSnapshot } from './follower-state'
import { createFollowerLogWriter } from './follower-writer'
import { createFollowerResets, type CacheCursor } from './follower-resets'
import { settlesSetup } from './follower-views'
import { closeOverlayForEvents, EMPTY_OVERLAY_STATE } from './overlay-store'
import type { SessionLog } from './session-log'
import { withoutEndedShells } from './shell-tails'
import { NO_TOOL_OUTPUTS, withoutSettledOutputs } from './tool-output-tails'
import {
  applyPageOutcome,
  EMPTY_WINDOW,
  withOlderEvents,
  type SessionCursor,
} from './session-window'
import { defaultKnownEventTypes } from './known-event-types'
import { logHeadOf } from './log-head'
import type { OlderFetch } from './session-older'
import { createThroughLoader } from './session-through'
import type { CacheHealth, StreamScheduler, WriteFailureTally } from './stream-ports'

export { HYDRATE_TIMEOUT_MS } from './follower-hydrate'
export { ESessionConnection, type SessionSnapshot }
export type SessionFollower = {
  getSnapshot(): SessionSnapshot
  subscribe(listener: () => void): () => void
  handleMessage(message: StreamServerMessage): void
  setConnection(phase: EStreamConnectionState): void
  setServerEventTypes(types: readonly string[] | undefined): void
  markResubscribing(): void
  loadOlder(): Promise<number>
  loadThrough(seq: number): Promise<number>
  cursor(): SessionCursor | undefined
  checkpoint(): void
  takeHealth(): CacheHealth
  close(): void
  hydrated: Promise<FollowerHydration>
}
export type SessionFollowerArgs = {
  sessionId: string
  log: SessionLog
  scheduler: StreamScheduler
  onResnap(): void
  eventSchema?: z.ZodType<RecordEvent> | undefined
  knownEventTypes?: ReadonlySet<string> | undefined
  views?: readonly PluginViewFold[] | undefined
  fetchOlder?: OlderFetch | undefined
  onTailUnsupported?: (() => void) | undefined
  writeFailures?: WriteFailureTally | undefined
}
type Inner = FollowedState

const seqOf = (raw: unknown): number | undefined => {
  if (typeof raw !== 'object' || raw === null) return undefined
  const seq: unknown = Reflect.get(raw, 'seq')
  return typeof seq === 'number' ? seq : undefined
}
export const createSessionFollower = (args: SessionFollowerArgs): SessionFollower => {
  const { sessionId, log, scheduler } = args
  const knownEventTypes = args.knownEventTypes ?? defaultKnownEventTypes
  let inner: Inner = {
    window: EMPTY_WINDOW,
    overlay: EMPTY_OVERLAY_STATE,
    frame: EMPTY_FRAME_FACTS,
    prompts: [],
    setupOutput: '',
    shells: {},
    toolOutputs: NO_TOOL_OUTPUTS,
    phase: EStreamConnectionState.Connecting,
    live: false,
    error: undefined,
    skipped: 0,
    writerAhead: false,
    fromCache: false,
  }
  const render = createFollowerRender({ scheduler, innerOf: () => inner })
  const cache: CacheCursor = { logHasEvents: false, completeFrom: undefined, keepOnBase: false }
  const writer = createFollowerLogWriter({
    ...args,
    windowOf: () => inner.window,
    completeFromOf: () => cache.completeFrom ?? (inner.window.cursor?.seq ?? 0) + 1,
  })
  let retryTimer: unknown
  let health = { skippedEvents: 0, unreadableBase: 0 }

  const settle = (next: Inner, publish: () => void): void => {
    inner = next
    scheduleRetryWake()
    publish()
  }

  const commit = (next: Inner): void => settle(next, render.schedule)
  const deferCommit = (next: Inner): void => settle(next, render.defer)
  const scheduleRetryWake = (): void => {
    if (retryTimer !== undefined) {
      scheduler.clearTimeout(retryTimer)
      retryTimer = undefined
    }
    const now = scheduler.now()
    const due = retryDeadlineMsOf(inner.window, now)
    if (due === undefined) return
    retryTimer = scheduler.setTimeout(() => {
      retryTimer = undefined
      commit({ ...inner })
    }, due - now)
  }

  const prepend = (visible: readonly RecordEvent[]): void => {
    commit({ ...inner, window: withOlderEvents({ window: inner.window, events: visible }) })
  }

  const extendOlder = (older: readonly RecordEvent[]): void => {
    const visible = visibleWithin({ state: inner.window.visibility, events: older })
    if (visible.length === 0) return
    writer.append({ events: visible, head: inner.window.cursor })
    prepend(visible)
  }

  const frames = createFollowerFrames({
    views: args.views,
    innerOf: () => inner,
    commit,
    onResnap: () => args.onResnap(),
  })

  const handleEvents = (message: Extract<StreamServerMessage, { type: 'events' }>): void => {
    const { window, fresh, skipped, issue } = applyPageOutcome({
      window: inner.window,
      page: { events: message.events, head: message.head, cursor: message.cursor },
      eventSchema: args.eventSchema,
      views: args.views,
    })
    if (fresh.length > 0) {
      cache.logHasEvents = true
      writer.append({ events: fresh, head: logHeadOf({ message, fresh }) })
    }
    if (message.events.some((raw) => seqOf(raw) === 1)) cache.completeFrom = 1
    const overlay = closeOverlayForEvents({ state: inner.overlay, events: window.events })
    health.skippedEvents += skipped
    if (skipped > 0) {
      console.warn(
        `session ${sessionId}: skipped ${skipped} event(s) this client cannot read: ${issue ?? 'unreadable event'}`,
      )
    }
    const next: Inner = {
      ...inner,
      window,
      overlay,
      shells: withoutEndedShells({ shells: inner.shells, events: message.events }),
      toolOutputs: withoutSettledOutputs({ outputs: inner.toolOutputs, events: message.events }),
      setupOutput: settlesSetup(message.events) ? '' : inner.setupOutput,
      live: message.live,
      error: undefined,
      skipped: inner.skipped + skipped,
      fromCache: false,
    }
    const reachedLive = message.live && !inner.live
    if (message.live || inner.live) commit(next)
    else deferCommit(next)
    if (reachedLive) {
      writer.checkpoint()
      backfill.start()
    } else writer.saveThrottled()
  }

  const resets = createFollowerResets({
    sessionId,
    log,
    cache,
    eventSchema: args.eventSchema,
    innerOf: () => inner,
    commit,
    prepend,
    writer,
    onUnreadableBase: () => {
      health.unreadableBase += 1
    },
    onTailUnsupported: args.onTailUnsupported,
  })

  const handleMessage = (message: StreamServerMessage): void => {
    if (message.type === 'events') handleEvents(message)
    else if (message.type === 'view') frames.handleView(message)
    else if (message.type === 'error') commit({ ...inner, error: message.code })
    else if (message.type === 'reset') resets.handleReset(message)
    else if (message.type === 'base') resets.handleBase(message)
    else if (
      message.type === 'frame' &&
      message.frame.type === 'tool-output' &&
      isSetupOutputCallId(message.frame.callId)
    ) {
      frames.handleSetupOutput(message.frame.text)
    } else if (message.type === 'frame' && message.frame.type === 'tool-output') {
      frames.handleToolOutput(message.frame)
    } else if (message.type === 'frame' && message.frame.type === 'shell-output') {
      frames.handleShellOutput(message.frame)
    } else if (
      message.type === 'overlay' ||
      message.type === 'delta' ||
      message.type === 'overlay-clear' ||
      message.type === 'frame'
    ) {
      frames.handleOverlayMessage(message)
    }
  }

  const loadOlder = createOlderLoader({
    log,
    sessionId,
    windowOf: () => inner.window,
    fetchOlder: args.fetchOlder,
    eventSchema: args.eventSchema,
    extend: extendOlder,
  })

  const olderFetch = args.fetchOlder
  const loadThrough = createThroughLoader({
    sessionId,
    windowOf: () => inner.window,
    fetchOlder:
      olderFetch === undefined ? undefined : (input) => olderFetch({ ...input, sessionId }),
    eventSchema: args.eventSchema,
    extend: extendOlder,
  })

  const backfill = createFollowerBackfill({
    sessionId,
    fetchOlder: args.fetchOlder,
    eventSchema: args.eventSchema,
    visibilityOf: () => inner.window.visibility,
    completeFromOf: () => cache.completeFrom,
    onRange: ({ events, fromSeq }) => {
      cache.completeFrom = fromSeq
      if (events.length > 0) {
        cache.logHasEvents = true
        writer.append({ events, head: inner.window.cursor })
        prepend(visibleWithin({ state: inner.window.visibility, events }))
      }
      writer.checkpoint()
    },
  })

  const hydrated = hydrateFollower({
    log,
    sessionId,
    views: args.views,
    scheduler,
    restore: ({ window, completeFrom: from }) => {
      if (inner.window.cursor !== undefined) return
      cache.completeFrom = from
      commit({ ...inner, window, fromCache: window.cursor !== undefined })
    },
  })

  return {
    getSnapshot: render.getSnapshot,
    subscribe: render.subscribe,
    handleMessage,
    setConnection: (phase) => {
      if (phase === inner.phase) return
      const toolOutputs =
        phase === EStreamConnectionState.Open ? inner.toolOutputs : NO_TOOL_OUTPUTS
      commit({ ...inner, phase, live: false, toolOutputs })
    },
    setServerEventTypes: (types) => {
      const writerAhead = types?.some((type) => !knownEventTypes.has(type)) ?? false
      if (writerAhead === inner.writerAhead) return
      commit({ ...inner, writerAhead })
    },
    markResubscribing: () => {
      commit({
        ...inner,
        live: false,
        toolOutputs: NO_TOOL_OUTPUTS,
        overlay: { ...inner.overlay, open: undefined },
      })
    },
    loadOlder,
    loadThrough,
    cursor: () => inner.window.cursor,
    checkpoint: writer.checkpoint,
    takeHealth: () => {
      const result = { ...writer.takeHealth(), ...health }
      health = { skippedEvents: 0, unreadableBase: 0 }
      return result
    },
    close: () => backfill.close(),
    hydrated,
  }
}
