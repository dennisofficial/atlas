import type { ContextRelief } from '@dltech/atlas-agent'
import type { EventOfType, RotationPendingAgent } from '@dltech/atlas-core'
import {
  contextPressure,
  EContextThreadKind,
  EReliefDecision,
  EReliefTrigger,
  heldByRotationOf,
  mainThreadKindOf,
  pendingRotationOf,
  rotatesAutomatically,
} from '@dltech/atlas-core'

import { AutoSummary } from './auto-summary'
import { meterReadingOf, windowOrNull, type MeterReading } from './rotation-inputs'
import { RotationRelief, type HeldRotationArgs } from './rotation-relief'
import { ERotationReason, ERotationStatus } from './rotation-telemetry'

export type { HeldRotationArgs, HeldRotationRecord, HeldRotationRuntime } from './rotation-relief'

type PendingRotation = EventOfType<'rotation-pending'>

export class HeldRotation {
  private queue: Promise<unknown> = Promise.resolve()
  private failedPendingSeq: number | undefined
  private readonly relief: RotationRelief
  private readonly autoSummary: AutoSummary

  constructor(private readonly args: HeldRotationArgs) {
    this.autoSummary = new AutoSummary({
      record: args.record,
      runtime: args.runtime,
      ids: args.ids,
      threadKind: () => {
        const runtime = args.runtime()
        return runtime === undefined
          ? EContextThreadKind.TopLevel
          : (args.threadKind ?? mainThreadKindOf(runtime.rotation))
      },
      ...(args.log === undefined ? {} : { log: args.log }),
      ...(args.lifetime === undefined ? {} : { signal: args.lifetime }),
      ...(args.onSummarySettled === undefined ? {} : { settled: args.onSummarySettled }),
    })
    this.relief = new RotationRelief(args)
  }

  async maybeAutoRotate(): Promise<void> {
    try {
      await this.serial(() => this.afterTurn())
    } catch (error) {
      this.relief.warnFailure(error)
    }
  }

  async releasePending(): Promise<void> {
    try {
      await this.serial(() => this.release({ turnRunning: this.blocked() }))
    } catch (error) {
      this.relief.warnFailure(error)
    }
  }

  async hasPending(): Promise<boolean> {
    try {
      return (await this.live()) !== undefined
    } catch (error) {
      this.relief.warnFailure(error)
      return true
    }
  }

  async holdBeforeIntake(args: { delivering: readonly string[] }): Promise<ReadonlySet<string>> {
    try {
      if ((await this.live()) === undefined) return new Set()
      await this.serial(() => this.release({ turnRunning: this.blocked() }))
      if ((await this.live()) === undefined) return new Set()
      return heldByRotationOf({ running: this.agentIds(), delivering: args.delivering })
    } catch (error) {
      this.relief.warnFailure(error)
      return new Set(args.delivering)
    }
  }

  runningAgents(): readonly RotationPendingAgent[] {
    return this.args.runningAgents()
  }

  contextRelief(): ContextRelief {
    return {
      ...this.relief.contextRelief(),
      beforeStep: async ({ projected, window, wait, signal }) => {
        const reading = meterReadingOf(this.args.record())
        return await this.autoSummary.beforeStep({
          reading: { used: projected ?? reading.used, window: windowOrNull(window) },
          wait,
          signal,
        })
      },
    }
  }

  summaryRunning(): boolean {
    return this.autoSummary.running()
  }

  async abandonSummary(): Promise<void> {
    await this.autoSummary.abandon()
  }

  private blocked(): boolean {
    return this.args.turnRunning() || this.args.draining()
  }

  private agentIds(): readonly string[] {
    return this.args.runningAgents().map((agent) => agent.agentId)
  }

  private serial(work: () => Promise<void>): Promise<void> {
    const run = this.queue.then(work, work)
    this.queue = run.catch(() => undefined)
    return run
  }

  private async afterTurn(): Promise<void> {
    if (this.args.draining()) return
    const record = this.args.record()
    if (record === undefined) return
    await record.eventCache().loopsReady()
    await this.autoSummary.settle(meterReadingOf(record))
    const reading = meterReadingOf(record)
    const choice = this.relief.decide({
      events: record.eventCache().visibleLoopEvents(),
      used: reading.used,
      window: reading.window,
      allowNudge: false,
    })
    const rotates = choice.kind === EReliefDecision.Rotate
    if (rotates && choice.trigger !== EReliefTrigger.Auto) {
      await this.relief.rotateFor({ choice, ...reading, signal: undefined, root: true })
      return
    }
    if ((await this.live()) !== undefined) return await this.release({ turnRunning: false })
    if (!rotates) return
    if (reading.used === null || reading.window === null) return
    if (this.args.runningAgents().length > 0) return await this.appendPending(reading)
    await this.relief.rotateFor({ choice, ...reading, signal: undefined, root: true })
  }

  private async release(args: { turnRunning: boolean }): Promise<void> {
    const pending = await this.live()
    if (pending === undefined || args.turnRunning) return
    if (this.args.runningAgents().length > 0) return
    if (await this.rotatePending(pending)) return
    this.failedPendingSeq = pending.seq
  }

  private async rotatePending(pending: PendingRotation): Promise<boolean> {
    try {
      const reading = meterReadingOf(this.args.record())
      return await this.relief.rotateTraced({
        reason: pending.auto === undefined ? ERotationReason.Manual : ERotationReason.Auto,
        root: true,
        ...reading,
        ...(pending.instructions === undefined ? {} : { instructions: pending.instructions }),
        ...(pending.auto === undefined ? {} : { auto: this.percentNow(pending.auto) }),
      })
    } catch (error) {
      this.relief.warnFailure(error)
      return false
    }
  }

  private async live(): Promise<PendingRotation | undefined> {
    const pending = await this.pending()
    if (pending === undefined || pending.seq === this.failedPendingSeq) return undefined
    if (pending.auto !== undefined && !this.automaticRotationAllowed()) return undefined
    return pending
  }

  private automaticRotationAllowed(): boolean {
    const runtime = this.args.runtime()
    if (runtime === undefined) return false
    return rotatesAutomatically({
      settings: runtime.rotation,
      threadKind: this.args.threadKind ?? mainThreadKindOf(runtime.rotation),
    })
  }

  private async pending(): Promise<PendingRotation | undefined> {
    const record = this.args.record()
    if (record === undefined) return undefined
    await record.eventCache().loopsReady()
    return pendingRotationOf(record.eventCache().visibleLoopEvents())
  }

  private async appendPending(reading: MeterReading): Promise<void> {
    const record = this.args.record()
    const { used, window } = reading
    if (record === undefined || used === null || window === null) return
    await this.relief.spanned({
      reason: ERotationReason.Auto,
      root: true,
      used,
      window,
      instructed: false,
      run: async () => {
        await record.append({
          threadId: record.threadId,
          runId: this.args.ids.nextRunId(),
          drafts: [
            {
              type: 'rotation-pending',
              agents: this.args.runningAgents(),
              auto: { percent: contextPressure({ used, window }).percent },
            },
          ],
        })
        return ERotationStatus.Pending
      },
    })
  }

  private percentNow(auto: { percent: number }): { percent: number } {
    const { used, window } = meterReadingOf(this.args.record())
    if (used === null || window === null || window <= 0) return auto
    return { percent: contextPressure({ used, window }).percent }
  }
}
