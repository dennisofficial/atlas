import { EHeldAction, EHeldOutcome, type InboxEntry, type ThreadId } from '@dltech/atlas-core'
import { OPERATOR_STOP_REASON, type LoopTurnRunner, type PauseSignal } from '@dltech/atlas-agent'
import { EFirstAction } from '@dltech/atlas-observability'

import { retryChildrenIn } from './child-retry'
import type { DrainInput } from './held-early-intake'
import type { ContextSeedGate } from './context-seed'
import type { HeldEnding } from './held-ending'
import type { HeldObservation } from './held-observation'
import type { HeldPrepare } from './held-prepare'
import { commandRunnerOf } from './held-command-runner'
import { ranQueuedCommand } from './held-runner'
import type { HeldSessionDeps } from './held-session-deps'
import { readHeldAction } from './held-snapshot'
import type { HeldTurns } from './held-turns'
import { preloadModelContext } from './context-preload'
import { startHeldTurn } from './held-turn-start'
import { isResizeEntry } from './held-inbox'
import { retryFailedWorkspace, settleWakeRetries } from './held-wake-retry'
import { handleResizeEntries, reconcileResizeGate } from './held-resize'
import { ETakeoverLap, type TakeOverFirstStep } from './held-takeover'
import { consumeStops } from './held-wait'
import { settleOperatorOnStop } from './operator-stop'
import { closeOpenTurn } from './orphan-turn'
import { oweOwnStoppedTurn } from './stop-debts'
import type { SessionRuntime } from './ports'
import { seedFailureOutcome } from './start-failure-record'
import type { SessionRecord } from './record/record-adapter'
import { STOPPED_BY_OPERATOR } from './turn-boundary'

export type Lapped = <T>(args: { lap: ETakeoverLap; work: () => Promise<T> }) => Promise<T>
type FirstStepWaiting = Omit<TakeOverFirstStep, 'action'>

export class HeldActions {
  private resumeAfterSeq = 0
  private startedTurn = false
  private shellsOwedSince: number | undefined
  private staged: (() => Promise<readonly InboxEntry[] | undefined>) | undefined
  private commands: ((entries: readonly InboxEntry[]) => Promise<boolean>) | undefined
  private retryChild: ((agentId: string) => Promise<boolean>) | undefined
  private settleRetries: ((entries: readonly InboxEntry[]) => Promise<void>) | undefined
  private drainInput: DrainInput | undefined

  constructor(
    private readonly args: {
      deps: HeldSessionDeps
      turns: HeldTurns
      prepare: HeldPrepare
      seed: ContextSeedGate
      ending: HeldEnding
      pause: PauseSignal
      draining(): boolean
      runtime(): SessionRuntime | undefined
      record(): SessionRecord | undefined
      observation(): HeldObservation | undefined
      childrenRunning(): number
      runningAgents(): readonly string[]
      rotationPending(): Promise<boolean>
      takeOverFirstStep(first: TakeOverFirstStep): void
      request(): void
    },
  ) {}

  attach(args: {
    logStaged: () => Promise<readonly InboxEntry[] | undefined>
    runCommands: (entries: readonly InboxEntry[]) => Promise<boolean>
    retryChild: (agentId: string) => Promise<boolean>
    settleWakeRetries: (entries: readonly InboxEntry[]) => Promise<void>
    drainInput: DrainInput
  }): void {
    this.staged = args.logStaged
    this.commands = commandRunnerOf({ run: args.runCommands, observation: this.args.observation })
    this.retryChild = args.retryChild
    this.settleRetries = args.settleWakeRetries
    this.drainInput = args.drainInput
  }

  async step(args: { runner: LoopTurnRunner; threadId: ThreadId; lap: Lapped }): Promise<void> {
    const { deps, ending, turns } = this.args
    if (ending.outcome !== undefined) return
    const turnRunning = turns.turnRunning
    if (this.args.draining()) return turnRunning ? undefined : ending.finish(EHeldOutcome.Drained)
    const rotationPending = await this.args.rotationPending()
    const snapshot = await args.lap({
      lap: ETakeoverLap.Decide,
      work: () =>
        readHeldAction({
          deps,
          threadId: args.threadId,
          draining: this.args.draining(),
          turnRunning,
          resumeAfterSeq: this.resumeAfterSeq,
          runtime: this.args.runtime(),
          record: this.args.record(),
          preparing: this.args.prepare.running,
          setupRunning: this.args.prepare.hasSetupRunning,
          childrenRunning: this.args.childrenRunning(),
          runningAgents: this.args.runningAgents(),
          rotationPending,
          shellsOwedSince: this.shellsOwedSince,
        }),
    })
    this.shellsOwedSince = snapshot.shellsOwedSince
    const { entries, action, resumable, inboxHead, failure, preparedBefore, queuedAt } = snapshot
    const waiting = { promptWaiting: snapshot.promptWaiting, preparedBefore, queuedAt }
    if (action === EHeldAction.StartTurn) preloadModelContext(this.args.record()?.eventCache())
    reconcileResizeGate({ record: this.args.record(), runtime: this.args.runtime() })
    if (await this.resized(entries)) return this.reconciled()
    if (action === EHeldAction.AbortTurn) {
      this.args.observation()?.invalidateRelease()
      return this.stopTurn()
    }
    const pending = snapshot.wakeRetryPending
    const retries = {
      pending,
      settle: this.settleRetries,
      held: this.args,
      threadId: args.threadId,
    }
    if (await settleWakeRetries({ action, entries, ...retries })) return this.reconciled()
    if (
      action !== EHeldAction.StartTurn &&
      (await this.settleStagedResize(await this.staged?.()))
    ) {
      return
    }
    if (!turnRunning && (await this.retryChildren({ entries, threadId: args.threadId }))) {
      return this.reconciled()
    }
    const ran = { action, entries, turnRunning, runCommands: this.commands, waiting }
    if (await ranQueuedCommand({ ...ran, firstStep: this.args.takeOverFirstStep })) {
      return this.reconciled()
    }
    switch (action) {
      case EHeldAction.ConsumeStop: {
        this.args.observation()?.invalidateRelease()
        await this.consumeStop({ entries })
        return
      }
      case EHeldAction.Prepare: {
        this.args.observation()?.invalidateRelease()
        this.prepare({ threadId: args.threadId, inboxHead, waiting })
        return
      }
      case EHeldAction.StartTurn: {
        await this.startTurn({
          runner: args.runner,
          threadId: args.threadId,
          entries,
          lap: args.lap,
          resumable,
          waiting,
          inboxHead,
        })
        return
      }
      case EHeldAction.Release: {
        const observation = this.args.observation()
        if (observation !== undefined && !observation.prepareRelease()) return
        await ending.releaseIdle({ entries, failure, threadId: args.threadId })
        return
      }
      case EHeldAction.Wait: {
        if (rotationPending) {
          this.args.takeOverFirstStep({ action: EFirstAction.Wait, ...waiting })
        }
        return
      }
    }
  }

  private async stopTurn(): Promise<void> {
    const owed = oweOwnStoppedTurn({
      record: this.args.record(),
      runId: () => this.args.deps.ids.nextRunId(),
      ...(this.args.deps.log === undefined ? {} : { log: this.args.deps.log }),
    })
    this.args.turns.abort(OPERATOR_STOP_REASON)
    await owed
  }

  private async settleStagedResize(entries: readonly InboxEntry[] | undefined): Promise<boolean> {
    const resized = entries?.filter(isResizeEntry) ?? []
    if (resized.length === 0) return false
    const handled = await this.resized(resized)
    if (handled) this.reconciled()
    return handled
  }

  private resized(entries: readonly InboxEntry[]): Promise<boolean> {
    return handleResizeEntries({
      entries,
      record: this.args.record(),
      calls: this.args.runtime()?.remoteCalls,
      runId: () => this.args.deps.ids.nextRunId(),
    })
  }

  private reconciled(): void {
    this.args.observation()?.invalidateRelease()
    this.args.request()
  }

  private async retryChildren(args: {
    entries: readonly InboxEntry[]
    threadId: ThreadId
  }): Promise<boolean> {
    const record = this.args.record()
    const retry = this.retryChild
    if (record === undefined || retry === undefined) return false
    return await retryChildrenIn({
      entries: args.entries,
      record,
      threadId: args.threadId,
      runId: () => this.args.deps.ids.nextRunId(),
      retry,
      ...(this.args.deps.log === undefined ? {} : { log: this.args.deps.log }),
    })
  }

  private async consumeStop(args: { entries: readonly InboxEntry[] }): Promise<void> {
    const { deps, turns } = this.args
    const record = this.args.record()
    await settleOperatorOnStop({ deps, record, runtime: this.args.runtime() })
    if (!this.args.prepare.resumed) await this.args.prepare.failStopped()
    await consumeStops({ deps, record, entries: args.entries })
    if (!turns.turnRunning) await closeOpenTurn({ deps, record, ending: STOPPED_BY_OPERATOR })
    this.resumeAfterSeq = record?.eventCache().currentHead().seq ?? this.resumeAfterSeq
    this.args.request()
  }

  private prepare(args: {
    threadId: ThreadId
    inboxHead: number
    waiting: FirstStepWaiting
  }): void {
    const runtime = this.args.runtime()
    const record = this.args.record()
    if (runtime === undefined || record === undefined) return
    this.args.takeOverFirstStep({ action: EFirstAction.Prepare, ...args.waiting })
    const started = !this.args.prepare.running
    this.args.prepare.start({
      runtime,
      record,
      threadId: args.threadId,
      inboxHead: args.inboxHead,
      promptWaiting: args.waiting.promptWaiting,
    })
    if (started && this.args.prepare.running) this.args.request()
  }

  private async startTurn(args: {
    runner: LoopTurnRunner
    threadId: ThreadId
    entries: readonly InboxEntry[]
    lap: Lapped
    resumable: boolean
    waiting: FirstStepWaiting
    inboxHead: number
  }): Promise<void> {
    const { deps, ending, turns } = this.args
    if (this.args.draining() || ending.outcome !== undefined) return
    const record = this.args.record()
    if (record === undefined) return
    const seeded = await args.lap({
      lap: ETakeoverLap.Seed,
      work: () => this.args.seed.ensure({ entries: args.entries }),
    })
    if (!seeded.ok) {
      ending.finish(
        await seedFailureOutcome({
          deps,
          record,
          threadId: args.threadId,
          epoch: ending.epoch,
          inboxHead: args.inboxHead,
          reason: seeded.reason,
        }),
      )
      return
    }
    this.args.takeOverFirstStep({ action: EFirstAction.Turn, ...args.waiting })
    this.resumeAfterSeq = record.eventCache().currentHead().seq ?? this.resumeAfterSeq
    if (args.waiting.preparedBefore && this.startedTurn) {
      retryFailedWorkspace({ held: this.args, threadId: args.threadId })
    }
    this.startedTurn = true
    startHeldTurn({
      deps,
      turns,
      record,
      pause: this.args.pause,
      runner: args.runner,
      threadId: args.threadId,
      resume: args.resumable,
      runtime: this.args.runtime(),
      queuedAt: args.waiting.queuedAt,
      inboxHead: args.inboxHead,
      drainInput: this.drainInput,
      refreshBranches: () => {
        if (this.args.draining() || ending.outcome !== undefined) return
        this.args.observation()?.refreshBranches()
      },
      onFault: () => ending.finish(EHeldOutcome.Faulted),
      onSettled: () => this.args.request(),
    })
  }
}
