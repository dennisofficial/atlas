import { describe, expect, it } from 'bun:test'

import { ERunFailureKind } from '../../events/run-failure'
import { initialSessionViewState, type SessionViewState } from '../../record/views/session-view'
import { sessionJustFailed } from '..'
import { T0, T1 } from './support'

const stateOf = (facts: Partial<SessionViewState['facts']>): SessionViewState => ({
  ...initialSessionViewState,
  facts: { ...initialSessionViewState.facts, prepared: true, ...facts },
})

const failure = (kind: ERunFailureKind) =>
  stateOf({ unfinishedFailure: { message: 'boom', kind, at: T0 } })

const idle = stateOf({})
const justFailed = (after: SessionViewState, before = idle) =>
  sessionJustFailed({ before, after, now: T1 })

describe('a session that fails', () => {
  it('counts a failed run, a failed start and a failed setup', () => {
    expect(justFailed(failure(ERunFailureKind.Stalled))).toBe(true)
    expect(justFailed(stateOf({ startFailure: { reason: 'no pod', at: T0 } }))).toBe(true)
    expect(
      justFailed(stateOf({ prepared: false, prepareFailure: { reason: 'no clone', at: T0 } })),
    ).toBe(true)
  })

  it('does not count an idle session, or a credential that the operator can repair', () => {
    expect(justFailed(idle)).toBe(false)
    expect(justFailed(failure(ERunFailureKind.Quota))).toBe(false)
    expect(justFailed(failure(ERunFailureKind.Auth))).toBe(false)
  })

  it('waits until the turn is over, and counts the same failure once', () => {
    const failed = failure(ERunFailureKind.Stalled)
    const stillOpen: SessionViewState = {
      ...failed,
      facts: { ...failed.facts, openTurn: { turnId: 'turn-1', startedAt: T0 } },
    }
    expect(justFailed(stillOpen)).toBe(false)
    expect(justFailed(failed, stillOpen)).toBe(true)
    expect(justFailed(failed, failed)).toBe(false)
  })
})
