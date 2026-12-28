import { EHeldAction, EHeldOutcome, type InboxEntry, type ThreadId } from '@dltech/atlas-core'
import { OPERATOR_STOP_REASON, type LoopTurnRunner } from '@dltech/atlas-agent'
import { EFirstAction } from '@dltech/atlas-observability'

import type { HeldActionArgs, Lapped } from './held-action-args'
import { HeldActionTurns } from './held-action-turns'
import { consumeStopOf } from './held-actions-stop'
import {
  closeArchivedTurnOf,
  settleArchivedSummaryOf,
  stopOutstandingCallsOf,
} from './held-archive-stop'
import { settleOperatorOnStop } from './operator-stop'
import { commandRunnerOf } from './held-command-runner'
import { HeldDecide } from './held-decide'
import type { DrainInput } from './held-early-intake'
import { isResizeEntry } from './held-inbox'
import { handleResizeEntries, reconcileResizeGate } from './held-resize'
import { ranQueuedCommand } from './held-runner'
import { settleWakeRetries } from './held-wake-retry'
import { preloadModelContext } from './context-preload'
import { retryChildrenIn } from './child-retry'
import { oweOwnStoppedTurn } from './stop-debts'

type HeldRecordEndings = (args: {
  entries: readonly InboxEntry[]
  ids: ReadonlySet<number>
}) => Promise<boolean>

export class HeldActions {
  private shellsOwedSince: number | undefined
  private staged: (() => Promise<readonly InboxEntry[] | undefined>) | undefined
  private commands: ((entries: readonly InboxEntry[]) => Promise<boolean>) | undefined
  private retryChild: ((agentId: string) => Promise<boolean>) | undefined
  private settleRetries: ((entries: readonly InboxEntry[]) => Promise<void>) | undefined
  private recordEndings: HeldRecordEndings | undefined
  private readonly decide = new HeldDecide()
  private readonly turnActions: HeldActionTurns

  constructor(private readonly args: HeldActionArgs) {
    this.turnActions = new HeldActionTurns(args)
  }

  attach(args: {
    logStaged: () => Promise<readonly InboxEntry[] | undefined>
    runCommands: (entries: readonly InboxEntry[]) => Promise<boolean>
    retryChild: (agentId: string) => Promise<boolean>
    settleWakeRetries: (entries: readonly InboxEntry[]) => Promise<void>
    recordHeldEndings: HeldRecordEndings
    drainInput: DrainInput
  }): void {
    this.staged = args.logStaged
    this.commands = commandRunnerOf({ run: args.runCommands, observation: this.args.observation })
    this.retryChild = args.retryChild
    this.settleRetries = args.settleWakeRetries
    this.recordEndings = args.recordHeldEndings
    this.turnActions.attachDrainInput(args.drainInput)
  }

  interrupt(): void {
    this.decide.interrupt()
  }

  async step(args: { runner: LoopTurnRunner; threadId: ThreadId; lap: Lapped }): Promise<void> {
    const { ending } = this.args
    if (ending.outcome !== undefined) return
    const turnRunning = this.args.turns.turnRunning
    if (this.args.draining()) return turnRunning ? undefined : ending.finish(EHeldOutcome.Drained)
    const rotationPending = await this.args.rotationPending()
    const { wakePrompts } = this.args.turns
    const waitingAtRead = wakePrompts.waiting
    const snapshot = await this.decide.read({
      deps: this.args.deps,
      threadId: args.threadId,
      draining: this.args.draining(),
      turnRunning,
      resumeAfterSeq: this.turnActions.resumeAfterSeq,
      runtime: this.args.runtime(),
      record: this.args.record(),
      preparing: this.args.prepare.running,
      setupRunning: this.args.prepare.hasSetupRunning,
      childrenRunning: this.args.childrenRunning(),
      runningAgents: this.args.runningAgents(),
      rotationPending,
      summaryRunning: this.args.summaryRunning(),
      shellsOwedSince: this.shellsOwedSince,
      holdUntil: this.args.holdUntil(),
      lap: args.lap,
      archiveLatched: ending.archiveLatched,
      request: () => this.args.request(),
    })
    if (snapshot === undefined) return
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
    if (action === EHeldAction.ReleaseArchived) {
      this.args.observation()?.invalidateRelease()
      ending.latchArchive()
      this.args.takeOverFirstStep({ action: EFirstAction.Release, ...waiting })
      await settleArchivedSummaryOf({ deps: this.args.deps, abandon: this.args.abandonSummary })
      await this.releasedArchived({ entries, threadId: args.threadId })
      return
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
        this.turnActions.resumeAfterSeq = await consumeStopOf({
          ...this.args,
          entries,
          resumeAfterSeq: this.turnActions.resumeAfterSeq,
        })
        this.args.request()
        return
      }
      case EHeldAction.Prepare: {
        this.args.observation()?.invalidateRelease()
        this.turnActions.prepare({ threadId: args.threadId, inboxHead, waiting })
        return
      }
      case EHeldAction.StartTurn: {
        await this.turnActions.start({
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
      case EHeldAction.RecordHeldEndings: {
        const recorded = await this.recordEndings?.({
          entries,
          ids: snapshot.heldEndingIds,
        })
        if (recorded === true) this.reconciled()
        return
      }
      case EHeldAction.Wait: {
        const { waitingPromptIds: promptIds } = snapshot
        if (turnRunning) wakePrompts.offer({ promptIds, queuedAt, waitingAtRead })
        if (rotationPending) {
          this.args.takeOverFirstStep({ action: EFirstAction.Wait, ...waiting })
        }
        return
      }
    }
  }

  private async releasedArchived(args: {
    entries: readonly InboxEntry[]
    threadId: ThreadId
  }): Promise<void> {
    const settled = await this.args.settleCrew()
    if (!settled) {
      await this.args.ending.handBack({ needsHolder: true })
      return
    }
    const record = this.args.record()
    await settleOperatorOnStop({ deps: this.args.deps, record, runtime: this.args.runtime() })
    if (!this.args.prepare.resumed) await this.args.prepare.failStopped()
    await stopOutstandingCallsOf({
      deps: this.args.deps,
      record,
      runtime: this.args.runtime(),
      threadId: args.threadId,
    })
    await closeArchivedTurnOf({ deps: this.args.deps, record, entries: args.entries })
    await this.args.ending.releaseArchived({ threadId: args.threadId })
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
}
