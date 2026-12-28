import { EReliefOutcome, type ContextRelief } from '@dltech/atlas-agent'
import {
  CONTEXT_NUDGE_LIFETIME_STEPS,
  contextNudgeSince,
  EReliefDecision,
  EReliefTrigger,
  mainThreadKindOf,
  reliefDecisionOf,
  reliefPolicyOf,
  type EContextThreadKind,
  type Event,
  type IdPort,
  type ReliefChoice,
  type ReliefFailures,
  type ReliefPolicy,
  type RotationPendingAgent,
} from '@dltech/atlas-core'
import { rotateNow } from '@dltech/atlas-native-commands'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import { AutoSummary } from './auto-summary'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'
import { meterReadingOf, percentOf, rotationInstructionsOf, windowOrNull } from './rotation-inputs'
import {
  appendRotationRefusal,
  NOT_ROTATED,
  type RotationAttempt,
  type TracedRotationArgs,
} from './rotation-refusal'
import { ERotationReason, ERotationStatus, nudgeSpan, rotationSpan } from './rotation-telemetry'

export type HeldRotationRecord = Pick<
  SessionRecord,
  'threadId' | 'eventCache' | 'append' | 'appendChecked'
>
export type HeldRotationRuntime = Pick<SessionRuntime, 'model' | 'rotation' | 'trace'>

export type HeldRotationArgs = {
  record(): HeldRotationRecord | undefined
  runtime(): HeldRotationRuntime | undefined
  ids: IdPort
  runningAgents(): readonly RotationPendingAgent[]
  turnRunning(): boolean
  draining(): boolean
  log?: LogPort | undefined
  threadKind?: EContextThreadKind | undefined
  lifetime?: AbortSignal | undefined
  onSummarySettled?: (() => void) | undefined
}

export type RotateChoice = Extract<ReliefChoice, { kind: EReliefDecision.Rotate }>
type NudgeChoice = Extract<ReliefChoice, { kind: EReliefDecision.Nudge }>

const HOLD: ReliefChoice = { kind: EReliefDecision.Hold }

const REASON_OF_TRIGGER: Readonly<Record<EReliefTrigger, ERotationReason>> = {
  [EReliefTrigger.Self]: ERotationReason.Self,
  [EReliefTrigger.Forced]: ERotationReason.Forced,
  [EReliefTrigger.Auto]: ERotationReason.Auto,
}

export class RotationRelief {
  private readonly failures: ReliefFailures = {}
  private lastFixedChars: number | undefined

  constructor(
    private readonly args: HeldRotationArgs,
    private readonly autoSummary: AutoSummary,
  ) {}

  decide(args: {
    events: readonly Event[]
    used: number | null
    window: number | null
    allowNudge: boolean
  }): ReliefChoice {
    const runtime = this.args.runtime()
    if (runtime === undefined) return HOLD
    try {
      return reliefDecisionOf({
        events: args.events,
        used: args.used,
        window: windowOrNull(args.window),
        policy: this.policyOf(runtime),
        threadKind: this.threadKind(runtime),
        failures: this.failures,
        allowNudge: args.allowNudge,
      })
    } catch (error) {
      this.warnFailure(error)
      return HOLD
    }
  }

  contextRelief(): ContextRelief {
    return {
      beforeStep: async ({ projected, window, wait, signal }) => {
        const reading = meterReadingOf(this.args.record())
        return await this.autoSummary.beforeStep({
          reading: { used: projected ?? reading.used, window: windowOrNull(window) },
          wait,
          signal,
        })
      },
      decide: ({ events, projected, window }) =>
        this.decide({ events, used: projected, window, allowNudge: true }),
      relieve: async ({ choice, projected, window, sizes, signal }): Promise<EReliefOutcome> => {
        this.lastFixedChars = (sizes.total ?? 0) - (sizes.messages ?? 0)
        try {
          if (choice.kind === EReliefDecision.Hold) return EReliefOutcome.Held
          if (choice.kind === EReliefDecision.Nudge) {
            await this.nudge({ choice, window: windowOrNull(window) })
            return EReliefOutcome.Nudged
          }
          const rotated = await this.rotateFor({
            choice,
            used: projected,
            window: windowOrNull(window),
            signal,
            root: false,
          })
          return rotated ? EReliefOutcome.Rotated : EReliefOutcome.Held
        } catch (error) {
          this.warnFailure(error)
          return EReliefOutcome.Held
        }
      },
    }
  }

  async rotateFor(args: {
    choice: RotateChoice
    used: number | null
    window: number | null
    signal: AbortSignal | undefined
    root: boolean
  }): Promise<boolean> {
    const { choice, used, window } = args
    const reason = REASON_OF_TRIGGER[choice.trigger]
    const agents = this.args.runningAgents()
    if (choice.trigger === EReliefTrigger.Auto && agents.length > 0) {
      await this.spanned({
        reason,
        root: args.root,
        used,
        window,
        instructed: false,
        run: async () => ERotationStatus.Held,
      })
      return false
    }
    const instructions = rotationInstructionsOf({ instructions: choice.instructions, agents })
    const auto = choice.trigger === EReliefTrigger.Self ? undefined : percentOf({ used, window })
    let attempt: RotationAttempt = NOT_ROTATED
    try {
      attempt = await this.attemptTraced({
        reason,
        root: args.root,
        used,
        window,
        instructions,
        auto,
        signal: args.signal,
      })
    } finally {
      if (!attempt.rotated) this.recordFailure({ choice, used })
    }
    if (attempt.rotated) return true
    await appendRotationRefusal({
      record: this.args.record(),
      ids: this.args.ids,
      trigger: choice.trigger,
      attempt,
      inTurn: !args.root && args.signal?.aborted !== true,
    })
    return false
  }

  async rotateTraced(args: TracedRotationArgs): Promise<boolean> {
    return (await this.attemptTraced(args)).rotated
  }

  private async attemptTraced(args: TracedRotationArgs): Promise<RotationAttempt> {
    let attempt: RotationAttempt = NOT_ROTATED
    const status = await this.spanned({
      reason: args.reason,
      root: args.root,
      used: args.used,
      window: args.window,
      instructed: args.instructions !== undefined,
      run: async () => {
        attempt = await this.rotateNowWith(args)
        return attempt.rotated ? ERotationStatus.Rotated : ERotationStatus.Refused
      },
    })
    if (status === ERotationStatus.Rotated) this.failures.forcedAtTokens = undefined
    return attempt
  }

  async spanned(args: {
    reason: ERotationReason
    root: boolean
    used: number | null
    window: number | null
    instructed: boolean
    run: () => Promise<ERotationStatus>
  }): Promise<ERotationStatus> {
    const record = this.args.record()
    const runtime = this.args.runtime()
    if (record === undefined || runtime === undefined) return ERotationStatus.Held
    const eventsBefore = record.eventCache().visibleLoopEvents()
    return await rotationSpan({
      ...args,
      trace: runtime.trace,
      threadId: record.threadId,
      model: runtime.model,
      threadKind: this.threadKind(runtime),
      policy: this.policyOf(runtime),
      eventsBefore,
      afterNudge: contextNudgeSince(eventsBefore) !== undefined,
      runningAgents: this.args.runningAgents().length,
      lastFixedChars: this.lastFixedChars,
      eventsAfter: () => record.eventCache().visibleLoopEvents(),
    })
  }

  warnFailure(error: unknown): void {
    this.args.log?.warn({
      source: 'holder.rotation',
      message: 'the rotation failed, so the context stays as it is',
      ...logFieldsOf({ error }),
    })
  }

  private threadKind(runtime: HeldRotationRuntime): EContextThreadKind {
    return this.args.threadKind ?? mainThreadKindOf(runtime.rotation)
  }

  private policyOf(runtime: HeldRotationRuntime): ReliefPolicy {
    return reliefPolicyOf({ settings: runtime.rotation, threadKind: this.threadKind(runtime) })
  }

  private recordFailure(args: { choice: RotateChoice; used: number | null }): void {
    if (args.choice.trigger === EReliefTrigger.Self)
      this.failures.requestCallId = args.choice.callId
    if (args.choice.trigger === EReliefTrigger.Forced && args.used !== null)
      this.failures.forcedAtTokens = args.used
  }

  private async nudge(args: { choice: NudgeChoice; window: number | null }): Promise<void> {
    const record = this.args.record()
    const runtime = this.args.runtime()
    if (record === undefined || runtime === undefined) return
    await nudgeSpan({
      trace: runtime.trace,
      threadId: record.threadId,
      model: runtime.model,
      threadKind: this.threadKind(runtime),
      contextTokens: args.choice.contextTokens,
      thresholdTokens: args.choice.thresholdTokens,
      window: args.window,
      policy: this.policyOf(runtime),
      run: async () => {
        await record.append({
          threadId: record.threadId,
          runId: this.args.ids.nextRunId(),
          drafts: [
            {
              type: 'nudge',
              text: args.choice.text,
              lifetimeSteps: CONTEXT_NUDGE_LIFETIME_STEPS,
              contextTokens: args.choice.contextTokens,
            },
          ],
        })
      },
    })
  }

  private async rotateNowWith(args: {
    auto?: { percent: number } | undefined
    instructions?: string | undefined
    window: number | null
    signal?: AbortSignal | undefined
  }): Promise<RotationAttempt> {
    const record = this.args.record()
    const runtime = this.args.runtime()
    if (record === undefined || runtime === undefined) return NOT_ROTATED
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
      windowTokens: args.window,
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
      return { rotated: false, reason: result.reason }
    }
    return { rotated: true }
  }
}
