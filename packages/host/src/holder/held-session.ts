import {
  crashLooped,
  hasUnconsumedArchiveStop,
  type HeldOutcome,
  type Lease,
  type ThreadId,
} from '@dltech/atlas-core'
import { PauseSignal } from '@dltech/atlas-agent'
import { logFieldsOf } from '@dltech/atlas-observability'

import { FencedSettlement } from './fenced-settlement'
import type { SessionRuntime } from './ports'
import { ContextSeedGate } from './context-seed'
import type { ContextRestoreGate } from './context/context-restore-gate'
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
import { readInboxPages } from './held-inbox'
import { heldSessionWiringOf } from './held-session-wiring'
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
  private readonly restore: ContextRestoreGate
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
    const wiring = heldSessionWiringOf({
      deps,
      sessionId: this.sessionId,
      lifetimeAbort: this.lifetimeAbort,
      wakeAbort: this.wakeAbort,
      pause: this.pause,
      draining: () => this.draining,
      runtime: () => this.runtime,
      record: () => this.record,
      observation: () => this.observation,
      crew: () => this.crew,
      reconciler: () => this.reconciler,
      takeOverFirstStep: (first) => this.takeOver?.firstStep(first),
    })
    this.turns = wiring.turns
    this.prepare = wiring.prepare
    this.seed = wiring.seed
    this.restore = wiring.restore
    this.actions = wiring.actions
    this.drain = wiring.drain
    this.rotation = wiring.rotation
    this.fenced = wiring.fenced
    this.ending = wiring.ending
    this.hold = wiring.hold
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
      contextReady: () => this.restore.opened(),
      request: () => this.reconciler?.request(),
      onLeaseLost: (error) => this.ending.lose(lostOutcome(error)),
    })
    this.crew = crew
    this.observation = observation
    takeOver.observationStarted()
    const archiveStopPending = await this.archiveStopPendingOf()
    await runTurnPrelude({
      takeOver,
      settle: () =>
        settleAndAdoptOf({
          crew,
          deps,
          runtime,
          record,
          threadId,
          continueChildren: !archiveStopPending,
        }),
      commands: archiveStopPending ? async () => undefined : wired.recoverCommands,
    })
    if (runtime.workspaceGate !== undefined) {
      this.prepare.followWorkspace({ record, threadId, attempt: runtime.workspaceGate.result })
    }
    runtime.workspaceGate?.hold(wired.branchesStarted)
    this.restore.afterWorkspace({ gate: runtime.workspaceGate, target: { record, threadId } })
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

  private async archiveStopPendingOf(): Promise<boolean> {
    let failures = 0
    for (;;) {
      try {
        const entries = await readInboxPages({
          plane: this.deps.plane,
          sessionId: this.sessionId,
          forThread: null,
        })
        return hasUnconsumedArchiveStop(entries)
      } catch (error) {
        if (this.lifetimeAbort.signal.aborted) return false
        failures += 1
        this.deps.log?.warn({
          source: 'holder.archive',
          message: `reading ${this.sessionId} to find an archive stop failed`,
          ...logFieldsOf({ error }),
        })
        const delay = Math.min(250 * 2 ** (failures - 1), 5_000)
        await new Promise<void>((resolve) => this.deps.timers.setTimeout(resolve, delay))
      }
    }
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
