import {
  ETurnCause,
  foldHostState,
  initialHostState,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  type IdPort,
  type RunId,
  type ThreadId,
  type RecordEvent,
} from '@dltech/atlas-core'

import type { HeldSessionDeps } from '../held-session-deps'
import type { TurnLog } from '../held-turns'
import type { RecordCache } from '../record/record-cache'
import type { AppendBody } from '../record/append-drafts'

export const THREAD = toThreadId('thread-turns')
export const AT = '2026-11-21T00:00:00.000Z'

export const fakeCacheOf = (args: {
  threadId: ThreadId
  events: readonly RecordEvent[]
  headSeq: number
  queued: string | null
  onReady?: (() => void) | undefined
}): Pick<
  RecordCache,
  'ready' | 'windowEvents' | 'hostState' | 'currentHead' | 'queuedSince' | 'loopState'
> => ({
  ready: async () => args.onReady?.(),
  windowEvents: () => args.events,
  hostState: () =>
    foldHostState({
      state: { ...initialHostState, threadId: args.threadId },
      events: args.events,
    }),
  loopState: () =>
    foldHostState({
      state: { ...initialHostState, threadId: args.threadId },
      events: args.events,
    }).loop.state,
  currentHead: () => ({
    seq: args.headSeq,
    hash: '' as ReturnType<RecordCache['currentHead']>['hash'],
  }),
  queuedSince: () => args.queued,
})

export class FakeLog implements TurnLog {
  readonly appended: AppendBody[] = []
  failAppend = false
  headSeq = 1
  queued: string | null = null
  readyCalls = 0

  constructor(
    readonly threadId: ThreadId = THREAD,
    private readonly events: readonly RecordEvent[] = [],
  ) {}

  eventCache(): ReturnType<TurnLog['eventCache']> {
    return fakeCacheOf({
      threadId: this.threadId,
      events: this.events,
      headSeq: this.headSeq,
      queued: this.queued,
      onReady: () => {
        this.readyCalls += 1
      },
    })
  }

  async append(args: {
    threadId: ThreadId
    runId: RunId
    drafts: readonly AppendBody[]
  }): Promise<never[]> {
    if (this.failAppend) throw new Error('append refused')
    this.appended.push(...args.drafts)
    return []
  }
}

const idsOf = (): IdPort => {
  let seq = 0
  const next = (): string => {
    seq += 1
    return String(seq)
  }
  return {
    nextThreadId: () => toThreadId(`thread-${next()}`),
    nextRunId: () => toRunId(`run-${next()}`),
    nextEventId: () => toEventId(`event-${next()}`),
    nextCallId: () => toCallId(`call-${next()}`),
  } as IdPort
}

export const depsOf = (over: Partial<HeldSessionDeps> = {}): HeldSessionDeps =>
  ({
    sessionId: 'session-turns',
    ids: idsOf(),
    timers: { now: () => Date.parse(AT) },
    ...over,
  }) as HeldSessionDeps

export const preparedBeforeLog = (): FakeLog =>
  new FakeLog(THREAD, [
    {
      type: 'workspace-prepared',
      id: toEventId('event-prepared'),
      seq: 1,
      at: AT,
      threadId: THREAD,
    },
  ] as RecordEvent[])

export const openTurnIn = (turnId: string): RecordEvent[] =>
  [
    {
      type: 'turn-started',
      turnId,
      cause: ETurnCause.Input,
      id: toEventId(`event-of-${turnId}`),
      seq: 1,
      at: AT,
      threadId: THREAD,
    },
  ] as RecordEvent[]
