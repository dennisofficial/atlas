import { describe, expect, it } from 'bun:test'

import { toRunId, toThreadId } from '../../../events/ids'
import { ERunFailureKind } from '../../../events/run-failure'
import { chainEvents } from '../../chain-events'
import type { RecordEvent, RecordEventBody } from '../../event'
import { ETurnCause } from '../../turns'
import { foldHostState, initialHostState } from '../host-state'
import { failedRunHoldsResumeOfState } from '../projections'

const NOW = '2026-12-04T12:00:00.000Z'
const THREAD = toThreadId('main')
const CHILD = toThreadId('child')
const RUN = toRunId('run-1')

const ASKED: RecordEventBody = { type: 'user-said', text: 'do the work', inboxId: 1 }
const STARTED: RecordEventBody = { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input }
const RESTARTED: RecordEventBody = {
  type: 'turn-started',
  turnId: 'turn-2',
  cause: ETurnCause.Input,
}
const RATE_LIMITED: RecordEventBody = {
  type: 'run-failed',
  failure: { kind: ERunFailureKind.RateLimited, message: 'usage limit reached' },
}

const eventsOf = (args: {
  bodies: readonly RecordEventBody[]
  childSeqs?: readonly number[]
}): readonly RecordEvent[] =>
  chainEvents({ threadId: THREAD, runId: RUN, epoch: 1, at: NOW, bodies: args.bodies }).map(
    (event) =>
      args.childSeqs?.includes(event.seq) === true ? { ...event, threadId: CHILD } : event,
  )

const holdsOf = (args: {
  bodies: readonly RecordEventBody[]
  childSeqs?: readonly number[]
}): boolean =>
  failedRunHoldsResumeOfState(foldHostState({ state: initialHostState, events: eventsOf(args) }))

describe('a failed run on the main thread holds the auto-resume', () => {
  it('sets on a failure no repair covers', () => {
    expect(holdsOf({ bodies: [ASKED, RATE_LIMITED] })).toBe(true)
  })

  it('clears on the next turn', () => {
    expect(holdsOf({ bodies: [ASKED, RATE_LIMITED, RESTARTED] })).toBe(false)
  })

  it('clears on a prompt the operator sends', () => {
    expect(
      holdsOf({
        bodies: [ASKED, RATE_LIMITED, { type: 'user-said', text: 'go on', inboxId: 2 }],
      }),
    ).toBe(false)
  })

  it('stays set when the failure is dismissed', () => {
    expect(
      holdsOf({
        bodies: [ASKED, RATE_LIMITED, { type: 'run-failure-dismissed', failureSeq: 2 }],
      }),
    ).toBe(true)
  })

  it('ignores a failure on a child thread', () => {
    expect(holdsOf({ bodies: [ASKED, RATE_LIMITED], childSeqs: [2] })).toBe(false)
  })

  it('stays set while only a child thread fails', () => {
    expect(holdsOf({ bodies: [ASKED, RATE_LIMITED, RATE_LIMITED], childSeqs: [3] })).toBe(true)
  })

  it('is not cleared by a child turn starting', () => {
    expect(holdsOf({ bodies: [ASKED, RATE_LIMITED, STARTED], childSeqs: [3] })).toBe(true)
  })
})
