import { PauseSignal } from '@dltech/atlas-agent'
import { EHeldOutcome } from '@dltech/atlas-core'

import { ContextSeedGate } from './context-seed'
import { ContextRestoreGate } from './context/context-restore-gate'
import type { CrewRoom } from './crew'
import { FencedSettlement } from './fenced-settlement'
import { HeldActions } from './held-actions'
import { settleArchivedCrewOf } from './held-archive-stop'
import type { HeldActionArgs } from './held-action-args'
import { HeldDrain } from './held-drain'
import { HeldEnding } from './held-ending'
import type { HeldObservation } from './held-observation'
import { HeldPrepare } from './held-prepare'
import type { HeldSessionDeps } from './held-session-deps'
import { HeldStartHold } from './held-start-hold'
import { HeldTurns } from './held-turns'
import type { SessionRuntime } from './ports'
import type { Reconciler } from './reconciler'
import type { SessionRecord } from './record/record-adapter'
import { HeldRotation } from './rotation'
import { settleTeammateRelaysOf } from './teammate-failure-relay'

export type HeldSessionWiring = {
  turns: HeldTurns
  prepare: HeldPrepare
  seed: ContextSeedGate
  restore: ContextRestoreGate
  actions: HeldActions
  drain: HeldDrain
  rotation: HeldRotation
  fenced: FencedSettlement
  ending: HeldEnding
  hold: HeldStartHold
}

export const heldSessionWiringOf = (args: {
  deps: HeldSessionDeps
  sessionId: string
  lifetimeAbort: AbortController
  wakeAbort: AbortController
  pause: PauseSignal
  draining: () => boolean
  runtime: () => SessionRuntime | undefined
  record: () => SessionRecord | undefined
  observation: () => HeldObservation | undefined
  crew: () => CrewRoom | undefined
  reconciler: () => Reconciler | undefined
  takeOverFirstStep: HeldActionArgs['takeOverFirstStep']
}): HeldSessionWiring => {
  const request = (): void => args.reconciler()?.request()
  const turns = new HeldTurns(args.deps)
  const seed = new ContextSeedGate({ deps: args.deps, runtime: args.runtime, record: args.record })
  const restore = new ContextRestoreGate({
    deps: args.deps,
    runtime: args.runtime,
    stopped: () => args.draining() || ending.outcome !== undefined,
  })
  const rotation = new HeldRotation({
    record: args.record,
    runtime: args.runtime,
    ids: args.deps.ids,
    runningAgents: () => args.crew()?.runningAgents() ?? [],
    turnRunning: () => turns.turnRunning,
    draining: args.draining,
    log: args.deps.log,
    lifetime: args.lifetimeAbort.signal,
    onSummarySettled: request,
  })
  turns.onTurnStart = () => {
    restore.retryAtTurnStart()
    void args.observation()?.turnStarted()
  }
  turns.wakePrompts.onWanted = request
  turns.onTurnEnd = async () => {
    void args.observation()?.turnEnded()
    await rotation.maybeAutoRotate()
    request()
  }
  const prepare = new HeldPrepare({
    deps: args.deps,
    seed,
    restore,
    abandoned: () => args.draining() || ending.outcome !== undefined,
    onSettled: ({ failed }) => {
      if (failed && !prepare.resumed) ending.finish(EHeldOutcome.Idle)
      else request()
    },
    onSetupEnded: request,
  })
  const fenced = new FencedSettlement(args.deps)
  const ending = new HeldEnding({
    sessionId: args.sessionId,
    deps: args.deps,
    lifetimeAbort: args.lifetimeAbort,
    turns,
    isDraining: args.draining,
    childrenHandoff: () => args.crew()?.handoffAll(),
    branches: () => args.observation()?.observer,
    record: args.record,
    runtime: args.runtime,
    reconciler: args.reconciler,
    beforeRelease: async () => {
      await Promise.all([
        args.observation()?.observeBeforeRelease(),
        settleTeammateRelaysOf({ deps: args.deps }),
      ])
    },
  })
  const hold = new HeldStartHold({
    deps: args.deps,
    epoch: () => ending.epoch,
    interrupt: () => actions.interrupt(),
    request,
  })
  const actions = new HeldActions({
    deps: args.deps,
    turns,
    prepare,
    seed,
    ending,
    pause: args.pause,
    wakeSignal: AbortSignal.any([args.lifetimeAbort.signal, args.wakeAbort.signal]),
    draining: args.draining,
    runtime: args.runtime,
    record: args.record,
    observation: args.observation,
    childrenRunning: () => args.crew()?.runningCount() ?? 0,
    runningAgents: () =>
      args
        .crew()
        ?.runningAgents()
        .map((agent) => agent.agentId) ?? [],
    summaryRunning: () => rotation.summaryRunning(),
    abandonSummary: () => rotation.abandonSummary(),
    settleCrew: () =>
      settleArchivedCrewOf({
        deps: args.deps,
        record: args.record(),
        runtime: args.runtime(),
        requestStop: () => args.crew()?.requestStopAll() ?? Promise.resolve(),
        settleIdle: () => args.crew()?.settleIdleAll() ?? Promise.resolve(),
      }),
    rotationPending: () => rotation.hasPending(),
    holdUntil: () => hold.current(),
    clearHold: () => hold.clear(),
    takeOverFirstStep: args.takeOverFirstStep,
    request,
  })
  const drain = new HeldDrain({
    deps: args.deps,
    sessionId: args.sessionId,
    pause: args.pause,
    turns,
    ending,
    record: args.record,
    childrenPause: () => args.crew()?.pauseAll(),
    childrenRunning: () => args.crew()?.runningCount() ?? 0,
    abandonSummary: () => rotation.abandonSummary(),
    pendingHandoff: () => args.runtime()?.remoteCalls.handoff(),
    trace: () => args.runtime()?.trace,
  })

  return { turns, prepare, seed, restore, actions, drain, rotation, fenced, ending, hold }
}
