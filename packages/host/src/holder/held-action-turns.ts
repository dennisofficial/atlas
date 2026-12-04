import type { LoopTurnRunner } from '@dltech/atlas-agent'
import { EHeldOutcome, type InboxEntry, type ThreadId } from '@dltech/atlas-core'
import { EFirstAction } from '@dltech/atlas-observability'

import type { HeldActionArgs, Lapped } from './held-action-args'
import type { DrainInput } from './held-early-intake'
import { ETakeoverLap, type TakeOverFirstStep } from './held-takeover'
import { recordHeldWake } from './held-wake-row'
import { startHeldTurn } from './held-turn-start'
import { retryFailedWorkspace } from './held-wake-retry'
import { seedFailureOutcome } from './start-failure-record'

type FirstStepWaiting = Omit<TakeOverFirstStep, 'action'>

export class HeldActionTurns {
  resumeAfterSeq = 0
  private startedTurn = false
  private drainInput: DrainInput | undefined

  constructor(private readonly args: HeldActionArgs) {}

  attachDrainInput(drainInput: DrainInput): void {
    this.drainInput = drainInput
  }

  prepare(args: { threadId: ThreadId; inboxHead: number; waiting: FirstStepWaiting }): void {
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
    if (started && this.args.prepare.running) {
      recordHeldWake({
        deps: this.args.deps,
        record,
        threadId: args.threadId,
        runtime,
        signal: this.args.wakeSignal,
      })
      this.args.request()
    }
  }

  async start(args: {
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
      work: () => this.args.seed.beforeTurn({ entries: args.entries, ...args.waiting }),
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
    await this.args.clearHold()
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
