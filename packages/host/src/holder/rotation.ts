import { EReliefOutcome, type ContextRelief } from '@dltech/atlas-agent'
import type { IdPort } from '@dltech/atlas-core'
import {
  AUTO_ROTATE_OFF,
  autoRotateAfterTurn,
  contextPressure,
  EAutoRotate,
  meterOfState,
} from '@dltech/atlas-core'
import { rotateNow } from '@dltech/atlas-native-commands'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'

export type HeldRotationRecord = Pick<SessionRecord, 'threadId' | 'eventCache' | 'append'>
export type HeldRotationRuntime = Pick<SessionRuntime, 'model' | 'rotation'>

export type HeldRotationArgs = {
  record(): HeldRotationRecord | undefined
  runtime(): HeldRotationRuntime | undefined
  ids: IdPort
  runningChildren(): number
  log?: LogPort | undefined
}

export class HeldRotation {
  constructor(private readonly args: HeldRotationArgs) {}

  async maybeAutoRotate(): Promise<void> {
    try {
      await this.rotate()
    } catch (error) {
      this.warnFailure(error)
    }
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

  private warnFailure(error: unknown): void {
    this.args.log?.warn({
      source: 'holder.rotation',
      message: 'the automatic rotation failed, so the context stays as it is',
      ...logFieldsOf({ error }),
    })
  }

  private async rotate(): Promise<void> {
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
    await this.rotateAuto({ percent: contextPressure({ used, window }).percent, signal: undefined })
  }

  private async rotateAuto(args: {
    percent: number
    signal: AbortSignal | undefined
  }): Promise<boolean> {
    if (this.args.runningChildren() > 0) return false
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
      auto: { percent: args.percent },
      ...(args.signal === undefined ? {} : { signal: args.signal }),
      log: (message) => this.args.log?.info({ source: 'holder.rotation', message }),
    })
    if (result.kind === 'refused') {
      this.args.log?.warn({
        source: 'holder.rotation',
        message: `the automatic rotation was refused: ${result.reason}`,
      })
      return false
    }
    return true
  }
}
