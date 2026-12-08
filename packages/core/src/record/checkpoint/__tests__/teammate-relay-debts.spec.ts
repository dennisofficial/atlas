import { describe, expect, it } from 'bun:test'

import { toEventId, toThreadId } from '../../../events/ids'
import type { RecordEvent, RecordEventBody } from '../../event'
import {
  TEAMMATE_RELAY_OWED_KIND,
  TEAMMATE_RELAY_PAID_KIND,
  teammateRelayOwedKeyOf,
  teammateRelayPaidKeyOf,
} from '../../teammate-relay-debts'
import { ETurnCause, ETurnEndedBy, ETurnOutcome } from '../../turns'
import { foldHostState, initialHostState } from '../host-state'
import { owedTeammateRelaysOfState } from '../projections'

const THREAD = toThreadId('thread-relay-debts')
const AT = '2026-12-08T00:00:00.000Z'

const owedOf = (bodies: readonly RecordEventBody[]): readonly string[] =>
  owedTeammateRelaysOfState(
    foldHostState({
      state: { ...initialHostState, threadId: THREAD },
      events: bodies.map(
        (body, index) =>
          ({
            ...body,
            id: toEventId(`event-${String(index + 1)}`),
            seq: index + 1,
            at: AT,
            threadId: THREAD,
          }) as RecordEvent,
      ),
    }),
  )

const turn = (turnId: string, outcome: ETurnOutcome): RecordEventBody[] => [
  { type: 'turn-started', turnId, cause: ETurnCause.Input },
  { type: 'turn-ended', turnId, outcome, by: ETurnEndedBy.Agent },
]

const owed = (turnId: string): RecordEventBody => ({
  type: 'fact-recorded',
  key: teammateRelayOwedKeyOf(turnId),
  kind: TEAMMATE_RELAY_OWED_KIND,
})

const paid = (turnId: string): RecordEventBody => ({
  type: 'fact-recorded',
  key: teammateRelayPaidKeyOf(turnId),
  kind: TEAMMATE_RELAY_PAID_KIND,
})

describe('owedTeammateRelaysOfState', () => {
  it('owes nothing for a log with no owed relay', () => {
    expect(owedOf(turn('turn-1', ETurnOutcome.Failed))).toEqual([])
  })

  it('keeps an owed relay across a later completed turn', () => {
    expect(
      owedOf([
        ...turn('turn-1', ETurnOutcome.Failed),
        owed('turn-1'),
        ...turn('turn-2', ETurnOutcome.Completed),
      ]),
    ).toEqual(['turn-1'])
  })

  it('clears only the relay that was paid', () => {
    expect(
      owedOf([
        ...turn('turn-1', ETurnOutcome.Failed),
        owed('turn-1'),
        ...turn('turn-2', ETurnOutcome.Failed),
        owed('turn-2'),
        paid('turn-1'),
      ]),
    ).toEqual(['turn-2'])
  })
})
