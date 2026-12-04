import {
  crashLooped,
  EHeldOutcome,
  type HeldOutcome,
  type Lease,
  type ThreadId,
} from '@dltech/atlas-core'
import { PauseSignal } from '@dltech/atlas-agent'

import { FencedSettlement } from './fenced-settlement'
import type { SessionRuntime } from './ports'
import { ContextSeedGate } from './context-seed'
import type { CrewRoom } from './crew'
import { logDriveFault } from './held-runner'
import { runTurnPrelude, settleAndAdoptOf } from './takeover-work'
import { HeldPrepare } from './held-prepare'
import { lostOutcome } from './lost-outcome'
import { heldReconcilerOf, type Reconciler } from './held-reconciler'
import type { SessionRecord } from './record/record-adapter'
import type { HeldSessionDeps } from './held-session-deps'
import { HeldTurns } from './held-turns'
import { ETakeoverLap, TakeOver } from './held-takeover'
import { quarantineOutcome } from './start-failure-record'
import { HeldEnding } from './held-ending'
import { cleanupHeld, teardownOf } from './held-cleanup'
import type { HeldObservation } from './held-observation'
import { HeldActions } from './held-actions'
import { HeldStartHold } from './held-start-hold'
import { wireHeldRun } from './held-wiring'
import { HeldDrain, abortCallsWaitingOnTheWorkspace } from './held-drain'
import { reconcileResizeGate } from './held-resize'
import { HeldRotation } from './rotation'

export type { HeldSessionDeps }

type RunArgs = { lease: Lease; threadId: ThreadId; claimMs?: number }

export class HeldSession {
  readonly sessionId: string
  private readonly deps: HeldSessionDeps
  private readonly lifetimeAbort = new AbortController()
  private readonly wakeAbort = new AbortController()
  private readonly pause = new PauseSignal()
  private readonly turns: HeldTurns
  private readonly prepare: HeldPrepare
  private readonly seed: ContextSeedGate
  private readonly actions: HeldActions
  private readonly drain: HeldDrain
  private readonly rotation: HeldRotation
  private draining = false
  private readonly hold: HeldStartHold
  private runtime: SessionRuntime | undefined
  private record: SessionRecord | undefined
  private observation: HeldObservation | undefined
  private crew: CrewRoom | undefined
  private reconciler: Reconciler | undefined
  private readonly fenced: FencedSettlement
  private readonly ending: HeldEnding
  runtimeOf(): SessionRuntime | undefined {
    return this.runtime
  }

  private settleFence = true
  private takeOver: TakeOver | undefined
  private readonly driveFault = (error: unknown): void => logDriveFault({ deps: this.deps, error })

  constructor(deps: HeldSessionDeps) {
    this.deps = deps
    this.sessionId = deps.sessionId
    this.turns = new HeldTurns(deps)
    this.seed = new ContextSeedGate({
      deps,
      runtime: () => this.runtime,
      record: () => this.record,
    })
    this.rotation = new HeldRotation({
      record: () => this.record,
      runtime: () => this.runtime,
      ids: deps.ids,
      runningAgents: () => this.crew?.runningAgents() ?? [],
      turnRunning: () => this.turns.turnRunning,
      draining: () => this.draining,
      log: deps.log,
    })
    this.turns.onTurnStart = () => void this.observation?.turnStarted()
    this.turns.onTurnEnd = async () => {
      void this.observation?.turnEnded()
      await this.rotation.maybeAutoRotate()
      this.reconciler?.request()
    }
    this.prepare = new HeldPrepare({
      deps,
      seed: this.seed,
      abandoned: () => this.draining || this.ending.outcome !== undefined,
      onSettled: ({ failed }) => {
        if (failed && !this.prepare.resumed) this.ending.finish(EHeldOutcome.Idle)
        else this.reconciler?.request()
      },
      onSetupEnded: () => {
        this.reconciler?.request()
      },
    })
    this.fenced = new FencedSettlement(deps)
    this.ending = new HeldEnding({
      sessionId: this.sessionId,
      deps,
      lifetimeAbort: this.lifetimeAbort,
      turns: this.turns,
      isDraining: () => this.draining,
      childrenHandoff: () => this.crew?.handoffAll(),
      branches: () => this.observation?.observer,
      record: () => this.record,
      runtime: () => this.runtime,
      reconciler: () => this.reconciler,
      beforeRelease: () => this.observation?.observeBeforeRelease() ?? Promise.resolve(),
    })
    this.hold = new HeldStartHold({
      deps,
      epoch: () => this.ending.epoch,
      interrupt: () => this.actions.interrupt(),
      request: () => this.reconciler?.request(),
    })
    this.actions = new HeldActions({
      deps,
      turns: this.turns,
      prepare: this.prepare,
      seed: this.seed,
      ending: this.ending,
      pause: this.pause,
      wakeSignal: AbortSignal.any([this.lifetimeAbort.signal, this.wakeAbort.signal]),
      draining: () => this.draining,
      runtime: () => this.runtime,
      record: () => this.record,
      observation: () => this.observation,
      childrenRunning: () => this.crew?.runningCount() ?? 0,
      runningAgents: () => this.crew?.runningAgents().map((agent) => agent.agentId) ?? [],
      rotationPending: () => this.rotation.hasPending(),
      holdUntil: () => this.hold.current(),
      clearHold: () => this.hold.clear(),
      takeOverFirstStep: (first) => this.takeOver?.firstStep(first),
      request: () => this.reconciler?.request(),
    })
    this.drain = new HeldDrain({
      deps,
      sessionId: this.sessionId,
      pause: this.pause,
      turns: this.turns,
      ending: this.ending,
      record: () => this.record,
      childrenPause: () => this.crew?.pauseAll(),
      childrenRunning: () => this.crew?.runningCount() ?? 0,
      pendingHandoff: () => this.runtime?.remoteCalls.handoff(),
      trace: () => this.runtime?.trace,
    })
  }

  notifyWake(): void {
    this.wake({ interruptProbe: true })
  }

  poll(): void {
    this.wake({ interruptProbe: false })
  }

  private wake(args: { interruptProbe: boolean }): void {
    if (this.draining || this.ending.outcome !== undefined) return
    if (args.interruptProbe) this.actions.interrupt()
    this.reconciler?.request()
  }

  beginDrain(): void {
    this.draining = true
    this.observation?.drain()
    this.pause.pause()
    this.record?.markDraining()
    abortCallsWaitingOnTheWorkspace({
      turns: this.turns,
      runtime: this.runtime,
      abandonWake: this.wakeAbort,
    })
    this.reconciler?.request()
  }

  run(args: RunArgs): Promise<HeldOutcome> {
    this.ending.begin(args.lease.epoch)
    return this.drive(args)
  }

  discard(): void {
    this.beginDrain()
    this.ending.lose()
  }

  async handoff(): Promise<void> {
    this.beginDrain()
    await this.drain.handoff()
  }

  private async drive(args: RunArgs): Promise<HeldOutcome> {
    try {
      await this.scope(args)
    } catch (error) {
      logDriveFault({ deps: this.deps, error })
      if (this.ending.outcome === undefined) await this.ending.settleFault({ ...args, error })
    }
    this.hold.clearTimer()
    this.wakeAbort.abort()
    return cleanupHeld({
      deps: this.deps,
      trace: this.runtime?.trace,
      outcome: () => this.ending.outcome,
      stopObservation: () => this.observation?.stop(),
      closeCrew: () => this.crew?.close({ draining: this.draining }).catch(this.driveFault),
      teardown: () =>
        teardownOf({
          deps: this.deps,
          runtime: this.runtime,
          record: this.record,
          turns: this.turns,
          ending: this.ending,
          settleFence: this.settleFence,
          fenced: this.fenced,
        }),
    })
  }

  private async scope(args: RunArgs): Promise<void> {
    const { lease, threadId } = args
    const { deps } = this
    this.hold.adopt(lease.holdUntil ?? null)
    if (crashLooped(lease)) {
      return this.ending.finish(await quarantineOutcome({ deps, lease, threadId }))
    }
    const takeOver = new TakeOver(deps, args.claimMs ?? 0)
    this.takeOver = takeOver
    const { runtime, record } = await takeOver.open({
      threadId,
      epoch: lease.epoch,
      signal: this.lifetimeAbort.signal,
      onLeaseLost: (error) => this.ending.lose(lostOutcome(error)),
      onRuntime: (opened) => {
        this.runtime = opened
        deps.onRuntimeReady?.()
      },
    })
    this.record = record
    reconcileResizeGate({ record, runtime })
    if (this.lifetimeAbort.signal.aborted) return record.fence()
    if (this.draining) record.markDraining()
    const { crew, observation, wired } = wireHeldRun({
      deps,
      runtime,
      record,
      threadId,
      epoch: lease.epoch,
      signal: this.lifetimeAbort.signal,
      turns: this.turns,
      rotation: this.rotation,
      actions: this.actions,
      draining: () => this.draining,
      request: () => this.reconciler?.request(),
      onLeaseLost: (error) => this.ending.lose(lostOutcome(error)),
    })
    this.crew = crew
    this.observation = observation
    takeOver.observationStarted()
    await runTurnPrelude({
      takeOver,
      settle: () => settleAndAdoptOf({ crew, deps, runtime, record, threadId }),
      commands: wired.recoverCommands,
    })
    if (runtime.workspaceGate !== undefined) {
      this.prepare.followWorkspace({ record, threadId, attempt: runtime.workspaceGate.result })
    }
    runtime.workspaceGate?.hold(wired.branchesStarted)
    void wired.branchesStarted.then(() => takeOver.branchesSettled())
    const completion = this.ending.waitForDrive()
    if (this.lifetimeAbort.signal.aborted || this.ending.outcome !== undefined) return
    const reconciler = heldReconcilerOf({
      deps,
      rotation: this.rotation,
      actions: this.actions,
      runner: wired.runner,
      threadId,
      lap: (worked) => this.lapped(worked),
    })
    this.reconciler = reconciler
    this.hold.watch()
    reconciler.request()
    await completion
  }

  private async lapped<T>(args: { lap: ETakeoverLap; work: () => Promise<T> }): Promise<T> {
    return this.takeOver === undefined ? args.work() : this.takeOver.lapped(args)
  }

  losePresence(): void {
    this.settleFence = false
    this.hold.clearTimer()
    this.ending.lose()
  }
}
