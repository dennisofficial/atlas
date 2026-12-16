import { EFinishReason, type Event } from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'

import type { AgentEvent } from '../events'
import { SdkCostUnknownError } from './errors'
import {
  checkedOptions,
  EStopReason,
  type ControlOptions,
  type ControlResult,
  type ControlState,
  type StopReason,
} from './options'
import { parseOutput, withOutputInstructions } from './output-schema'
import { resumeSeedOf } from './resume-seed'
import { StepMeter } from './step-meter'

export type TurnControlsBegin = {
  controller: AbortController
  events: readonly Event[]
  resume: boolean
}

type UnrefTimer = ReturnType<typeof setTimeout> & { unref?: () => void }

const CONTROL_STOP = 'atlas-sdk-control-stop'

const textOfParts = (event: Event): string | undefined => {
  if (event.type !== 'assistant-said') return undefined
  const text = event.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('')
  return text.trim() === '' ? undefined : text
}

const isToolSettled = (event: Event): boolean =>
  event.type === 'tool-result' || event.type === 'tool-denied'

const isNewWork = (event: Event): boolean => event.type === 'user-said' || event.type === 'nudge'

export class TurnControls<T = unknown> {
  private readonly options: ControlOptions<T>
  private controller: AbortController | undefined
  private timer: UnrefTimer | undefined
  private startedAt = 0
  private meter = new StepMeter()
  private readonly pending = new Set<string>()
  private stopReason: StopReason | undefined
  private costUnknown = false
  private replyText: string | undefined

  constructor(options: ControlOptions<T> = {}) {
    this.options = checkedOptions(options)
  }

  get stopped(): boolean {
    return this.stopReason !== undefined
  }

  systemPrompt(prompt?: string): string | undefined {
    if (this.options.output === undefined) return prompt
    return withOutputInstructions(prompt, this.options.output)
  }

  begin({ controller, events, resume }: TurnControlsBegin): void {
    this.clearTimer()
    this.controller = controller
    this.startedAt = Date.now()
    this.meter.reset()
    this.pending.clear()
    this.stopReason = undefined
    this.costUnknown = false
    this.replyText = undefined
    if (resume) this.seed(events)
    this.armTimeout()
    this.decide()
    if (this.stopReason !== undefined && this.pending.size === 0) this.abortNow()
  }

  observe(event: AgentEvent): void {
    if (event.type !== 'event') return
    const record = event.event
    if (this.stopReason !== undefined && isNewWork(record)) {
      this.abortNow()
      return
    }
    const stepsBefore = this.meter.steps
    this.count(record)
    this.rememberReply(record)
    if (this.atBoundary({ stepsBefore, record })) this.decide()
    if (this.stopReason === undefined || this.pending.size > 0) return
    if (!isToolSettled(record)) return
    this.abortNow()
  }

  end(): void {
    this.clearTimer()
    this.controller = undefined
  }

  async finish<R extends ControlResult>(
    result: R,
  ): Promise<R & { output?: T | undefined; stopReason?: StopReason | undefined }> {
    this.clearTimer()
    if (this.costUnknown) throw new SdkCostUnknownError({ spentUsd: this.meter.costUsd })
    const stamped =
      this.stopReason === undefined ? result : { ...result, stopReason: this.stopReason }
    const output = this.outputOf(result)
    if (output === undefined) return stamped as R & { output?: T | undefined }
    return { ...stamped, output } as R & { output?: T | undefined }
  }

  private outputOf(result: ControlResult<unknown>): T | undefined {
    const schema = this.options.output
    if (schema === undefined) return undefined
    const text = this.finalTextOf(result)
    if (text === undefined) return undefined
    return parseOutput(schema, text)
  }

  private seed(events: readonly Event[]): void {
    const seed = resumeSeedOf(events)
    this.meter.reset(seed)
    for (const call of seed.pending) this.pending.add(call)
  }

  private count(record: Event): void {
    this.meter.observe(record)
    if (record.type === 'tool-called') this.pending.add(record.callId)
    if (record.type === 'tool-result' || record.type === 'tool-denied') {
      this.pending.delete(record.callId)
    }
  }

  private atBoundary({ stepsBefore, record }: { stepsBefore: number; record: Event }): boolean {
    if (this.meter.steps !== stepsBefore) return true
    return isToolSettled(record) && this.pending.size === 0
  }

  private rememberReply(record: Event): void {
    if (record.type !== 'assistant-said') return
    this.replyText = record.finish === EFinishReason.ToolCalls ? undefined : textOfParts(record)
  }

  private state(): ControlState {
    return {
      steps: this.meter.steps,
      costUsd: this.meter.priced ? this.meter.costUsd : undefined,
      elapsedMs: Date.now() - this.startedAt,
    }
  }

  private decide(): void {
    if (this.stopReason !== undefined) return
    if (this.controller === undefined || this.controller.signal.aborted) return
    const reason = this.reasonNow()
    if (reason === undefined) return
    this.stopReason = reason
    if (reason === EStopReason.MaxCost && !this.meter.priced) this.costUnknown = true
  }

  private reasonNow(): StopReason | undefined {
    const { maxSteps, maxCostUsd, stopWhen } = this.options
    if (maxSteps !== undefined && this.meter.steps >= maxSteps) return EStopReason.MaxSteps
    if (maxCostUsd !== undefined && (!this.meter.priced || this.meter.costUsd >= maxCostUsd)) {
      return EStopReason.MaxCost
    }
    return stopWhen?.(this.state()) === true ? EStopReason.StopWhen : undefined
  }

  private abortNow(): void {
    if (this.controller === undefined || this.controller.signal.aborted) return
    this.controller.abort(CONTROL_STOP)
  }

  private armTimeout(): void {
    const ms = this.options.timeoutMs
    if (ms === undefined || this.controller === undefined) return
    const timer: UnrefTimer = setTimeout(() => {
      this.timer = undefined
      if (this.controller === undefined || this.controller.signal.aborted) return
      this.stopReason ??= EStopReason.Timeout
      this.abortNow()
    }, ms)
    timer.unref?.()
    this.timer = timer
  }

  private clearTimer(): void {
    if (this.timer === undefined) return
    clearTimeout(this.timer)
    this.timer = undefined
  }

  private finalTextOf(result: ControlResult<unknown>): string | undefined {
    if (result.status !== ETurnStatus.Completed) return undefined
    return result.text ?? this.replyText
  }
}
