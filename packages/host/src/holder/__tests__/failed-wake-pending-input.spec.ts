import { describe, expect, it } from 'bun:test'

import {
  EHeldAction,
  ESandboxWakeOutcome,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  foldHostState,
  initialHostState,
  initialLoopState,
  toCallId,
  toThreadId,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { drainNeedsHolder } from '../held-needs-holder'
import type { HeldSessionDeps } from '../held-session-deps'
import type { SessionRecord } from '../record/record-adapter'
import { eventsOf, snapshotOf } from './held-snapshot-fixture'
import { withThreadSummaries } from './thread-summaries'

const THREAD = toThreadId('thr_1')
const CALL = toCallId('call_shell')
const AT = '2026-12-05T17:33:14.000Z'

const answerPosted = (inboxId: number): RecordEventBody => ({
  type: 'input-posted',
  inboxId,
  kind: 'operator-answer',
  postedAt: AT,
  callId: CALL,
})

const parkedCall: readonly RecordEventBody[] = [
  { type: 'workspace-prepared' },
  { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
  { type: 'user-said', text: 'log in to eas', inboxId: 186 },
  { type: 'tool-called', callId: CALL, name: 'operator_shell_input', input: {}, ordinal: 0 },
  { type: 'tool-dispatched', callId: CALL, name: 'operator_shell_input' },
  { type: 'tool-parked', callId: CALL, name: 'operator_shell_input' },
  { type: 'turn-ended', turnId: 'turn-1', outcome: ETurnOutcome.Completed, by: ETurnEndedBy.Host },
]

const failedWake: readonly RecordEventBody[] = [
  { type: 'turn-started', turnId: 'turn-2', cause: ETurnCause.Input },
  answerPosted(187),
  { type: 'sandbox-wake-started', wakeId: 'wake-1', provider: 'agent37' },
  {
    type: 'sandbox-wake-ended',
    wakeId: 'wake-1',
    outcome: ESandboxWakeOutcome.Failed,
    durationMs: 60_000,
    reason: 'agent37 instance is waking',
    inboxHead: 187,
  },
  { type: 'turn-ended', turnId: 'turn-2', outcome: ETurnOutcome.Failed, by: ETurnEndedBy.Host },
]

const messagePosted: RecordEventBody = {
  type: 'input-posted',
  inboxId: 189,
  kind: 'message',
  postedAt: AT,
  text: 'are you there',
}

const actionOf = async (bodies: readonly RecordEventBody[]): Promise<EHeldAction> =>
  (await snapshotOf({ events: eventsOf(bodies) })).action

const drainWants = (events: readonly RecordEvent[]): Promise<boolean> =>
  drainNeedsHolder({
    deps: {
      sessionId: 'session-1',
      plane: withThreadSummaries({
        readInbox: async () => [],
        readEvents: async () => ({ events: [], next: undefined }),
        readSession: async () => ({ podParkedAt: null }),
        currentLease: async () => ({
          lease: { sessionId: 'session-1', epoch: 0, holdUntil: null },
          live: false,
        }),
      }),
      timers: { now: () => Date.parse(AT) },
    } as unknown as HeldSessionDeps,
    record: {
      eventCache: () => ({
        threadId: () => THREAD,
        bookkeeping: () => ({ workspace: () => ({ prepared: true, failure: undefined }) }),
        loopState: () => initialLoopState(),
        hostState: () =>
          foldHostState({ state: { ...initialHostState, threadId: THREAD }, events: [...events] }),
      }),
    } as unknown as SessionRecord,
    turnRunning: false,
  })

describe('a failed wake with logged input above its inbox head (prod 2026-12-05)', () => {
  it('waits on the answer the failed wake already covered', async () => {
    expect(await actionOf([...parkedCall, ...failedWake])).toBe(EHeldAction.Wait)
  })

  it('starts a new turn, and so a new wake, for a logged answer above the head', async () => {
    expect(await actionOf([...parkedCall, ...failedWake, answerPosted(188)])).toBe(
      EHeldAction.StartTurn,
    )
  })

  it('starts a new turn for the logged message and answers above the head', async () => {
    const bodies = [
      ...parkedCall,
      ...failedWake,
      answerPosted(188),
      messagePosted,
      answerPosted(190),
    ]
    const snapshot = await snapshotOf({ events: eventsOf(bodies) })
    expect(snapshot.action).toBe(EHeldAction.StartTurn)
    expect(snapshot.failure?.inboxHead).toBe(187)
  })

  it('keeps wanting a holder on a drain while logged input sits above the head', async () => {
    expect(await drainWants(eventsOf([...parkedCall, ...failedWake]))).toBe(false)
    expect(await drainWants(eventsOf([...parkedCall, ...failedWake, answerPosted(188)]))).toBe(true)
  })
})
