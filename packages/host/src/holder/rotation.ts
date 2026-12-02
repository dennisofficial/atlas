import { EReliefOutcome, type ContextRelief } from '@dltech/atlas-agent'
import type { EventOfType, IdPort, RotationPendingAgent } from '@dltech/atlas-core'
import {
  AUTO_ROTATE_OFF,
  autoRotateAfterTurn,
  contextPressure,
  EAutoRotate,
  heldByRotationOf,
  meterOfState,
  pendingRotationOf,
} from '@dltech/atlas-core'
import { rotateNow } from '@dltech/atlas-native-commands'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'

export type HeldRotationRecord = Pick<SessionRecord, 'threadId' | 'eventCache' | 'append'>
export type HeldRotationRuntime = Pick<SessionRuntime, 'model' | 'rotation'>
type PendingRotation = EventOfType<'rotation-pending'>

export type HeldRotationArgs = {
  record(): HeldRotationRecord | undefined
  runtime(): HeldRotationRuntime | undefined
  ids: IdPort
  runningAgents(): readonly RotationPendingAgent[]
  turnRunning(): boolean
  draining(): boolean
  log?: LogPort | undefined
}

export class HeldRotation {
  private inFlight: Promise<void> | undefined

  constructor(private readonly args: HeldRotationArgs) {}

  /** Runs at turn end, when the turn that just settled no longer holds the rotation back. */
  async maybeAutoRotate(): Promise<void> {
    try {
      await this.serial(() => this.afterTurn())
    } catch (error) {
      this.warnFailure(error)
    }
  }

  /** Runs wherever nothing else holds the record: a lap before it reads the inbox, or an intake. */
  async releasePending(): Promise<void> {
    try {
      await this.serial(() => this.release({ turnRunning: this.blocked() }))
    } catch (error) {
      this.warnFailure(error)
    }
  }

  async hasPending(): Promise<boolean> {
    try {
      return (await this.pending()) !== undefined
    } catch (error) {
      this.warnFailure(error)
      return true
    }
  }

  /**
   * Runs the pending rotation an inbox pass would otherwise cut in front of, and names the
   * sub-agents whose output that pass has to leave queued until the rotation lands.
   */
  async holdBeforeIntake(args: { delivering: readonly string[] }): Promise<ReadonlySet<string>> {
    try {
      if ((await this.pending()) === undefined) return new Set()
      await this.serial(() => this.release({ turnRunning: this.blocked() }))
      if ((await this.pending()) === undefined) return new Set()
      return heldByRotationOf({ running: this.agentIds(), delivering: args.delivering })
    } catch (error) {
      this.warnFailure(error)
      return new Set(args.delivering)
    }
  }

  runningAgents(): readonly RotationPendingAgent[] {
    return this.args.runningAgents()
  }

  contextRelief(): ContextRelief {
    return {
      atPercent: () => this.args.runtime()?.rotation.autoRotateAtPercent ?? AUTO_ROTATE_OFF,
      relieve: async ({ percent, signal }): Promise<EReliefOutcome> => {
        try {
          const rotated = await this.rotateAuto({ percent, signal })
          return rotated ? EReliefOutcome.Rotated : EReliefOutcome.Held
        } catch (error) {
          this.warnFailure(error)
          return EReliefOutcome.Held
        }
      },
    }
  }

  private blocked(): boolean {
    return this.args.turnRunning() || this.args.draining()
  }

  private agentIds(): readonly string[] {
    return this.args.runningAgents().map((agent) => agent.agentId)
  }

  private warnFailure(error: unknown): void {
    this.args.log?.warn({
      source: 'holder.rotation',
      message: 'the rotation failed, so the context stays as it is',
      ...logFieldsOf({ error }),
    })
  }

  private serial(work: () => Promise<void>): Promise<void> {
    const running = this.inFlight
    if (running !== undefined) return running
    const started = work()
    const settled = started.finally(() => {
      this.inFlight = undefined
    })
    this.inFlight = settled
    return settled
  }

  private async afterTurn(): Promise<void> {
    if (this.args.draining()) return
    if ((await this.pending()) !== undefined) return await this.release({ turnRunning: false })
    const record = this.args.record()
    const runtime = this.args.runtime()
    if (record === undefined || runtime === undefined) return
    const meter = meterOfState(record.eventCache().hostState())
    const used = meter?.used ?? null
    const window = meter?.window ?? null
    const decision = autoRotateAfterTurn({
      used,
      window,
      atPercent: runtime.rotation.autoRotateAtPercent,
    })
    if (decision !== EAutoRotate.AtTurnEnd) return
    if (used === null || window === null) return
    const percent = contextPressure({ used, window }).percent
    if (this.args.runningAgents().length > 0) return await this.appendPending({ percent })
    await this.rotateAuto({ percent, signal: undefined })
  }

  private async release(args: { turnRunning: boolean }): Promise<void> {
    const pending = await this.pending()
    if (pending === undefined || args.turnRunning) return
    if (this.args.runningAgents().length > 0) return
    await this.rotateNowWith({
      ...(pending.instructions === undefined ? {} : { instructions: pending.instructions }),
      ...(pending.auto === undefined ? {} : { auto: this.percentNow(pending.auto) }),
    })
  }

  private async pending(): Promise<PendingRotation | undefined> {
    const record = this.args.record()
    if (record === undefined) return undefined
    await record.eventCache().loopsReady()
    return pendingRotationOf(record.eventCache().visibleLoopEvents())
  }

  private async appendPending(args: { percent: number }): Promise<void> {
    const record = this.args.record()
    if (record === undefined) return
    await record.append({
      threadId: record.threadId,
      runId: this.args.ids.nextRunId(),
      drafts: [
        {
          type: 'rotation-pending',
          agents: this.args.runningAgents(),
          auto: { percent: args.percent },
        },
      ],
    })
  }

  private percentNow(auto: { percent: number }): { percent: number } {
    const record = this.args.record()
    const meter = record === undefined ? undefined : meterOfState(record.eventCache().hostState())
    const used = meter?.used ?? null
    const window = meter?.window ?? null
    if (used === null || window === null || window <= 0) return auto
    return { percent: contextPressure({ used, window }).percent }
  }

  private async rotateAuto(args: {
    percent: number
    signal: AbortSignal | undefined
  }): Promise<boolean> {
    if (this.args.runningAgents().length > 0) return false
    return await this.rotateNowWith({ auto: { percent: args.percent }, signal: args.signal })
  }

  private async rotateNowWith(args: {
    auto?: { percent: number } | undefined
    instructions?: string | undefined
    signal?: AbortSignal | undefined
  }): Promise<boolean> {
    const record = this.args.record()
    const runtime = this.args.runtime()
    if (record === undefined || runtime === undefined) return false
    const result = await rotateNow({
      model: runtime.model,
      visibleEvents: () => record.eventCache().visibleLoopEvents(),
      append: async (drafts) => {
        await record.append({
          threadId: record.threadId,
          runId: this.args.ids.nextRunId(),
          drafts,
        })
      },
      ...(args.auto === undefined ? {} : { auto: args.auto }),
      ...(args.instructions === undefined ? {} : { instructions: args.instructions }),
      ...(args.signal === undefined ? {} : { signal: args.signal }),
      log: (message) => this.args.log?.info({ source: 'holder.rotation', message }),
    })
    if (result.kind === 'refused') {
      this.args.log?.warn({
        source: 'holder.rotation',
        message: `the rotation was refused: ${result.reason}`,
      })
      return false
    }
    return true
  }
}
