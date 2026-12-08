import { describe, expect, it } from 'bun:test'

import { toEventId, toThreadId } from '../../../events/ids'
import type { RecordEvent, RecordEventBody } from '../../event'
import { ETurnCause, ETurnEndedBy, ETurnOutcome } from '../../turns'
import { foldHostState, initialHostState } from '../host-state'
import { lastTurnEndedOfState } from '../projections'

const THREAD = toThreadId('thread-last-ended')
const AT = '2026-12-08T00:00:00.000Z'

const eventsOf = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  bodies.map(
    (body, index) =>
      ({
        ...body,
        id: toEventId(`event-${String(index + 1)}`),
        seq: index + 1,
        at: AT,
        threadId: THREAD,
      }) as RecordEvent,
  )

const lastEndedOf = (bodies: readonly RecordEventBody[]) =>
  lastTurnEndedOfState(
    foldHostState({ state: { ...initialHostState, threadId: THREAD }, events: eventsOf(bodies) }),
  )

const started = (turnId: string): RecordEventBody => ({
  type: 'turn-started',
  turnId,
  cause: ETurnCause.Input,
})

describe('lastTurnEndedOfState', () => {
  it('is empty before any turn ended', () => {
    expect(lastEndedOf([started('turn-1')])).toBeUndefined()
  })

  it('keeps the outcome and operator turn of the latest ending', () => {
    expect(
      lastEndedOf([
        started('turn-1'),
        {
          type: 'turn-ended',
          turnId: 'turn-1',
          outcome: ETurnOutcome.Completed,
          by: ETurnEndedBy.Agent,
          notify: { pending: [], operatorTurn: true },
        },
        started('turn-2'),
        {
          type: 'turn-ended',
          turnId: 'turn-2',
          outcome: ETurnOutcome.Failed,
          by: ETurnEndedBy.Agent,
          notify: { pending: [], operatorTurn: false },
        },
      ]),
    ).toEqual({
      turnId: 'turn-2',
      outcome: ETurnOutcome.Failed,
      by: ETurnEndedBy.Agent,
      operatorTurn: false,
    })
  })

  it('leaves out the operator turn of an ending recorded without notify facts', () => {
    expect(
      lastEndedOf([
        started('turn-1'),
        {
          type: 'turn-ended',
          turnId: 'turn-1',
          outcome: ETurnOutcome.Failed,
          by: ETurnEndedBy.Host,
        },
      ]),
    ).toEqual({ turnId: 'turn-1', outcome: ETurnOutcome.Failed, by: ETurnEndedBy.Host })
  })
})
