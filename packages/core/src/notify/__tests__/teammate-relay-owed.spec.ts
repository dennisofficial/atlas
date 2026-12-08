import { describe, expect, it } from 'bun:test'

import { toEventId, toRunId, toThreadId } from '../../events/ids'
import { ERunFailureKind } from '../../events/run-failure'
import { foldHostState, initialHostState } from '../../record/checkpoint/host-state'
import { hashSchema, type RecordEvent, type RecordEventBody } from '../../record/event'
import { ETurnCause, ETurnEndedBy, ETurnOutcome } from '../../record/turns'
import { deriveStatus } from '../../record/views/derive-status'
import { notifyMomentOf } from '../moment'
import { teammateRelayOwedAtEnd, turnEndMomentOf } from '../teammate-relay-owed'

const THREAD = toThreadId('thread-relay')
const AT = '2026-12-08T00:00:00.000Z'
const HASH = hashSchema.parse('1'.repeat(64))
const TURN = 'turn-1'

const stamp = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  bodies.map(
    (body, index) =>
      ({
        ...body,
        id: toEventId(`event-${String(index + 1)}`),
        seq: index + 1,
        threadId: THREAD,
        runId: toRunId('run-1'),
        depth: 0,
        at: AT,
        epoch: 1,
        prevHash: HASH,
      }) as RecordEvent,
  )

const failedWith = (kind: ERunFailureKind): RecordEventBody[] => [
  { type: 'turn-started', turnId: TURN, cause: ETurnCause.Input },
  { type: 'run-failed', failure: { kind, message: 'boom' } } as RecordEventBody,
]

const FAILED = { outcome: ETurnOutcome.Failed, by: ETurnEndedBy.Agent }

const owedOf = (args: {
  bodies: readonly RecordEventBody[]
  ending?: { outcome: ETurnOutcome; by: ETurnEndedBy }
  operatorTurn?: boolean
  queuedSince?: string | null
}) => {
  const events = stamp(args.bodies)
  const state = foldHostState({ state: { ...initialHostState, threadId: THREAD }, events })
  const preview = {
    state,
    threadId: THREAD,
    turnId: TURN,
    ending: args.ending ?? FAILED,
    seq: events.length + 1,
    queuedSince: args.queuedSince ?? null,
    now: AT,
  }
  return {
    owed: teammateRelayOwedAtEnd({ ...preview, operatorTurn: args.operatorTurn ?? false }),
    preview,
    events,
  }
}

const postAppendMomentOf = (args: {
  events: readonly RecordEvent[]
  ending: { outcome: ETurnOutcome; by: ETurnEndedBy }
  queuedSince: string | null
}) => {
  const ended = stamp([
    ...args.events,
    { type: 'turn-ended', turnId: TURN, ...args.ending } as RecordEventBody,
  ])
  const state = foldHostState({ state: { ...initialHostState, threadId: THREAD }, events: ended })
  const status = deriveStatus({
    facts: state.facts,
    live: true,
    queuedSince: args.queuedSince,
    pending: state.pending,
    now: AT,
  }).state
  return notifyMomentOf({ ending: args.ending, status })
}

describe('teammateRelayOwedAtEnd', () => {
  it('owes the relay of a failed turn the operator did not start', () => {
    expect(owedOf({ bodies: failedWith(ERunFailureKind.Overloaded) }).owed).toBe(true)
  })

  it('owes nothing for an operator turn', () => {
    expect(
      owedOf({ bodies: failedWith(ERunFailureKind.Overloaded), operatorTurn: true }).owed,
    ).toBe(false)
  })

  it('owes nothing for a completed or stopped turn', () => {
    const bodies = failedWith(ERunFailureKind.Overloaded)
    const completed = { outcome: ETurnOutcome.Completed, by: ETurnEndedBy.Agent }
    const stopped = { outcome: ETurnOutcome.Stopped, by: ETurnEndedBy.Operator }

    expect(owedOf({ bodies, ending: completed }).owed).toBe(false)
    expect(owedOf({ bodies, ending: stopped }).owed).toBe(false)
  })

  it('owes nothing when the failure leaves the session waiting for credentials', () => {
    expect(owedOf({ bodies: failedWith(ERunFailureKind.Auth) }).owed).toBe(false)
  })

  it('owes the relay of a credential failure when input is already queued', () => {
    expect(owedOf({ bodies: failedWith(ERunFailureKind.Auth), queuedSince: AT }).owed).toBe(true)
  })

  it('owes the relay of a turn the host interrupted', () => {
    const interrupted = { outcome: ETurnOutcome.Interrupted, by: ETurnEndedBy.Host }

    expect(
      owedOf({ bodies: failedWith(ERunFailureKind.Overloaded), ending: interrupted }).owed,
    ).toBe(true)
  })
})

describe('turnEndMomentOf', () => {
  const cases = [
    { kind: ERunFailureKind.Overloaded, queuedSince: null },
    { kind: ERunFailureKind.Auth, queuedSince: null },
    { kind: ERunFailureKind.Auth, queuedSince: AT },
    { kind: ERunFailureKind.Quota, queuedSince: null },
  ]

  for (const { kind, queuedSince } of cases) {
    it(`matches the moment read after the append for a ${kind} failure, queued ${String(queuedSince !== null)}`, () => {
      const { preview, events } = owedOf({ bodies: failedWith(kind), queuedSince })

      expect(turnEndMomentOf(preview)).toBe(
        postAppendMomentOf({ events, ending: FAILED, queuedSince }),
      )
    })
  }
})
