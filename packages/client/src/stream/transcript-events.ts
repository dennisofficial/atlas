import {
  CORE_EVENT_TYPES,
  isBlobRef,
  sandboxWakesOf,
  type Event,
  type RecordEvent,
  type SandboxWake,
} from '@dltech/atlas-core'

import { SANDBOX_WAKE_EVENT_TYPE } from '../transcript/sandbox-wake-entry'

type CoreRecordEvent = Extract<RecordEvent, Event>

const isCoreEvent = (event: RecordEvent): event is CoreRecordEvent =>
  CORE_EVENT_TYPES.has(event.type)

type WithoutChain<TEvent> = TEvent extends unknown ? Omit<TEvent, 'epoch' | 'prevHash'> : never

const withoutChain = <TEvent extends { epoch: number; prevHash: string }>(
  event: TEvent,
): WithoutChain<TEvent> => {
  const { epoch: _epoch, prevHash: _prevHash, ...rest } = event
  return rest as WithoutChain<TEvent>
}

const compactedOf = (event: Extract<RecordEvent, { type: 'history-summarised' }>): Event => ({
  ...withoutChain(event),
  type: 'history-compacted',
  replaced: event.throughSeq - event.fromSeq + 1,
})

const resolvedOf = (event: Event): Event => {
  if (event.type === 'tool-result' && isBlobRef(event.output)) {
    return { ...event, output: event.output.$blob.preview }
  }
  if (event.type === 'tool-called' && isBlobRef(event.input)) {
    const { input: _input, ...rest } = event
    return rest
  }
  return event
}

/**
 * A plugin's own event, carried untouched: this package cannot name its body, so the surface says
 * which plugin types it parsed and the plugin's own fold narrows them.
 */
const carriedOf = (event: RecordEvent): Event => withoutChain(event) as unknown as Event

const NO_PLUGIN_TYPES: ReadonlySet<string> = new Set()

const wakeEventOf = (args: { event: RecordEvent; wake: SandboxWake | undefined }): Event | null => {
  if (args.wake === undefined) return null
  return {
    ...withoutChain(args.event),
    type: SANDBOX_WAKE_EVENT_TYPE,
    wake: args.wake,
  } as unknown as Event
}

const transcriptEventOf = (args: {
  event: RecordEvent
  pluginTypes: ReadonlySet<string>
  wakes: ReadonlyMap<number, SandboxWake>
}): Event | null => {
  const { event, pluginTypes } = args
  const type: string = event.type
  switch (event.type) {
    case 'history-rewound':
      return null
    case 'input-consumed':
      return event.command === undefined ? null : carriedOf(event)
    case 'input-refused':
    case 'fact-recorded':
    case 'retry-scheduled':
    case 'branches-observed':
    case 'workspace-prepared':
    case 'workspace-prepare-failed':
    case 'workspace-step':
    case 'session-start-failed':
    case 'session-start-retried':
    case 'sandbox-wake-ended':
      return null
    case 'sandbox-wake-started':
      return wakeEventOf({ event, wake: args.wakes.get(event.seq) })
    case 'history-summarised':
      return compactedOf(event)
    default:
      if (isCoreEvent(event)) return resolvedOf(withoutChain(event))
      return pluginTypes.has(type) ? carriedOf(event) : null
  }
}

type CachedEvents = { pluginTypes: ReadonlySet<string>; events: Event[] }

type CachedEvent = { pluginTypes: ReadonlySet<string>; transcript: Event | null }

const cache = new WeakMap<readonly RecordEvent[], CachedEvents>()

const eventCache = new WeakMap<RecordEvent, CachedEvent>()

const stableTranscriptEventOf = (args: {
  event: RecordEvent
  pluginTypes: ReadonlySet<string>
  wakes: ReadonlyMap<number, SandboxWake>
}): Event | null => {
  if (args.event.type === 'sandbox-wake-started') return transcriptEventOf(args)
  const cached = eventCache.get(args.event)
  if (cached !== undefined && cached.pluginTypes === args.pluginTypes) return cached.transcript
  const transcript = transcriptEventOf(args)
  eventCache.set(args.event, { pluginTypes: args.pluginTypes, transcript })
  return transcript
}

export const transcriptEventsOf = (
  events: readonly RecordEvent[],
  pluginTypes: ReadonlySet<string> = NO_PLUGIN_TYPES,
): Event[] => {
  const cached = cache.get(events)
  if (cached !== undefined && cached.pluginTypes === pluginTypes) return cached.events
  const wakes = new Map(sandboxWakesOf(events).map((wake) => [wake.startedSeq, wake]))
  const turnStart = events.findLast((event) => event.type === 'turn-started')
  const mapped = events.flatMap((event) => {
    if (
      (event.type === 'run-failed' || event.type === 'turn-failed') &&
      turnStart?.threadId === event.threadId &&
      event.seq < turnStart.seq
    )
      return []
    const transcript = stableTranscriptEventOf({ event, pluginTypes, wakes })
    return transcript === null ? [] : [transcript]
  })
  cache.set(events, { pluginTypes, events: mapped })
  return mapped
}
