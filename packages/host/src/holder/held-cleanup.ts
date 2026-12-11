import { EHeldOutcome, type HeldOutcome } from '@dltech/atlas-core'
import { ESpan, spanWith, type TracePort } from '@dltech/atlas-observability'

import type { HeldEnding } from './held-ending'
import type { HeldSessionDeps } from './held-session-deps'
import { teardownHeld } from './held-teardown'
import type { HeldTurns } from './held-turns'
import { LifecycleLaps } from './lifecycle-laps'
import type { SessionRuntime } from './ports'
import type { FencedSettlement } from './fenced-settlement'
import type { SessionRecord } from './record/record-adapter'

export const teardownOf = (args: {
  deps: HeldSessionDeps
  runtime: SessionRuntime | undefined
  record: SessionRecord | undefined
  turns: HeldTurns
  ending: HeldEnding
  settleFence: boolean
  fenced: FencedSettlement
}): Promise<HeldOutcome> =>
  teardownHeld({
    deps: args.deps,
    runtime: args.runtime,
    record: args.record,
    turnRunning: args.turns.turnRunning,
    kind: args.ending.outcome ?? EHeldOutcome.Faulted,
    handedBackNeedsHolder: args.ending.needsHolderOfHandBack,
    released: args.ending.released,
    settleFence: args.settleFence,
    epoch: args.ending.epoch,
    fenced: args.fenced,
    archivedRelease: args.ending.archivedRelease,
  })

export const cleanupHeld = (args: {
  deps: HeldSessionDeps
  trace: TracePort | undefined
  outcome: () => EHeldOutcome | undefined
  stopObservation: () => Promise<void> | undefined
  closeCrew: () => Promise<void> | undefined
  teardown: () => Promise<HeldOutcome>
}): Promise<HeldOutcome> =>
  spanWith(args.trace, {
    name: ESpan.Cleanup,
    root: true,
    fields: { sessionId: args.deps.sessionId },
    run: async (span) => {
      const laps = new LifecycleLaps(() => args.deps.timers.now())
      try {
        await laps.time({
          name: 'observationStop',
          work: async () => {
            await (args.stopObservation() ?? Promise.resolve())
          },
        })
        await laps.time({
          name: 'crewClose',
          work: async () => {
            await (args.closeCrew() ?? Promise.resolve())
          },
        })
        return await laps.time({ name: 'teardown', work: args.teardown })
      } finally {
        span.set({
          timings: laps.values(),
          extra: { outcome: args.outcome() ?? EHeldOutcome.Faulted },
        })
      }
    },
  })
