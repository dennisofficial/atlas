import { describe, expect, it } from 'bun:test'

import { EHeldOutcome, type HeldOutcome } from '@dltech/atlas-core'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import { cleanupHeld } from '../held-cleanup'
import type { HeldSessionDeps } from '../held-session-deps'
import { FakeClock } from './rig-fakes'

const SESSION = 'session-cleanup'

const cleanupOf = (args: {
  clock: FakeClock
  trace: RecordingTracer
  stopObservation?: () => Promise<void> | undefined
  closeCrew?: () => Promise<void> | undefined
  teardown?: () => Promise<HeldOutcome>
}): Promise<HeldOutcome> =>
  cleanupHeld({
    deps: { sessionId: SESSION, timers: args.clock } as unknown as HeldSessionDeps,
    trace: args.trace,
    outcome: () => EHeldOutcome.Idle,
    stopObservation: args.stopObservation ?? (() => undefined),
    closeCrew: args.closeCrew ?? (() => undefined),
    teardown: args.teardown ?? (async () => ({ kind: EHeldOutcome.Idle, needsHolder: false })),
  })

describe('a holder cleanup', () => {
  it('records one holder.cleanup span with a lap per phase and no phase counted twice', async () => {
    const clock = new FakeClock()
    const trace = new RecordingTracer()

    const outcome = await cleanupOf({
      clock,
      trace,
      stopObservation: async () => {
        clock.advance(4)
      },
      closeCrew: async () => {
        clock.advance(6)
      },
      teardown: async () => {
        clock.advance(9)
        return { kind: EHeldOutcome.Idle, needsHolder: false }
      },
    })

    const [span] = trace.named(ESpan.Cleanup)
    expect(span?.ended).toBe(true)
    expect(span?.parent).toBeUndefined()
    expect(span?.fields.sessionId).toBe(SESSION)
    expect(span?.fields.extra).toEqual({ outcome: EHeldOutcome.Idle })
    expect(span?.fields.timings).toEqual({ observationStop: 4, crewClose: 6, teardown: 9 })
    expect(Object.values(span?.fields.timings ?? {}).reduce((sum, ms) => sum + ms, 0)).toBe(19)
    expect(clock.now()).toBe(19)
    expect(outcome).toEqual({ kind: EHeldOutcome.Idle, needsHolder: false })
  })

  it('skips the absent observation and crew, and still returns the teardown outcome', async () => {
    const clock = new FakeClock()

    const outcome = await cleanupOf({ clock, trace: new RecordingTracer() })

    expect(outcome).toEqual({ kind: EHeldOutcome.Idle, needsHolder: false })
    expect(clock.now()).toBe(0)
  })

  it('closes the span when the teardown throws', async () => {
    const clock = new FakeClock()
    const trace = new RecordingTracer()

    await expect(
      cleanupOf({
        clock,
        trace,
        teardown: async () => {
          clock.advance(3)
          throw new Error('teardown failed')
        },
      }),
    ).rejects.toThrow('teardown failed')

    const [span] = trace.named(ESpan.Cleanup)
    expect(span?.ended).toBe(true)
    expect(span?.fields.timings).toEqual({ observationStop: 0, crewClose: 0, teardown: 3 })
  })
})
