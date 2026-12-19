import {
  isResumableOf,
  outstandingApprovalOf,
  type EventDraft,
  type IdPort,
  type ThreadId,
} from '@dltech/atlas-core'
import {
  ETurnStatus,
  OPERATOR_STOP_REASON,
  type LoopTurnRunner,
  type TurnOutcome,
} from '@dltech/atlas-agent'
import { answerApproval, type ApprovalAnswer } from './approvals'
import type { TurnControls } from './controls'
import type { EventHub } from './events'
import type { SdkIntake } from './intake'
import { laneDraftOf } from './lanes'
import { EAgentStatus, type AgentStatus } from './lifecycle'
import { withOwnership } from './ownership'
import { driveThread, recoverThread } from './recovery'
import { RunningTurn } from './running-turn'
import { RuntimeBusyError, type AgentRuntime, type RuntimeLease } from './runtime'
import type { SdkRecord } from './store-record'
import { ThreadLifecycle } from './thread-lifecycle'
import type { Tooling } from './tools'
import type { SendInput, TurnResult } from './types'

export type TurnDriverArgs<T> = {
  runner: LoopTurnRunner
  intake: SdkIntake
  hub: EventHub
  threadId: ThreadId
  record: SdkRecord
  ids: IdPort
  tooling: Tooling
  runtime: AgentRuntime | undefined
  controls: TurnControls
  reportTurn: (outcome: TurnOutcome) => void
  result: (outcome: TurnOutcome) => Promise<TurnResult<T>>
  resolveModel: () => Promise<unknown>
  interruptedOutcome: () => TurnOutcome
  resetResult?: (() => void) | undefined
  settledResult?: (() => boolean) | undefined
  continueTurn?: ((outcome: TurnOutcome) => Promise<readonly EventDraft[] | undefined>) | undefined
}

type Request = { input?: SendInput; answer?: ApprovalAnswer; cancel?: boolean }

export class TurnDriver<T> {
  private running: RunningTurn<T> | undefined
  private readonly lifecycle: ThreadLifecycle

  constructor(private readonly args: TurnDriverArgs<T>) {
    this.lifecycle = new ThreadLifecycle(args)
  }

  async deliver(input: SendInput): Promise<unknown> {
    if (this.args.runtime) return this.args.intake.post(laneDraftOf(input))
    if (this.running?.controller.signal.aborted) await this.running.result
    return this.send(input)
  }

  async send(input: SendInput): Promise<TurnResult<T>> {
    const running = this.running
    if (!running) return this.start({ input })
    if (
      running.finishing ||
      running.stopping ||
      (running.controller.signal.aborted && this.args.controls.stopped)
    ) {
      await running.result
      return this.send(input)
    }
    if (!running.cancelled && !running.controller.signal.aborted) {
      running.revision++
      if (running.opening) running.opening.push(input)
      else await this.args.intake.enqueue({ drafts: [laneDraftOf(input)] })
    }
    return running.result
  }

  resume(): Promise<TurnResult<T>> {
    return this.running?.result ?? this.start({})
  }

  async status(): Promise<AgentStatus> {
    return (await this.snapshot()).status
  }

  snapshot() {
    return this.lifecycle.snapshot({
      opening: this.running?.opening !== undefined,
      active: this.running !== undefined,
      stopping: this.running?.cancelled ?? false,
    })
  }

  async pause(): Promise<AgentStatus> {
    if (this.running) {
      this.running.requestPause()
      await this.running.result
    }
    const status = await this.status()
    if (status.status === EAgentStatus.Running || status.status === EAgentStatus.Stopping) {
      throw new RuntimeBusyError(this.args.threadId)
    }
    return status
  }

  async stop(): Promise<AgentStatus> {
    const running = this.running
    if (running) {
      running.requestStop()
      await running.result
    } else {
      await this.start({ cancel: true })
    }
    return this.status()
  }

  async respondToApproval(answer: ApprovalAnswer): Promise<TurnResult<T>> {
    if (this.running) await this.running.result
    if (this.running) throw new Error('Cannot answer an approval during another turn')
    return this.start({ answer })
  }

  interrupt(): void {
    this.running?.controller.abort(OPERATOR_STOP_REASON)
  }

  private start(request: Request): Promise<TurnResult<T>> {
    const { runtime, threadId } = this.args
    this.running = new RunningTurn({
      lifecycle: this.lifecycle,
      input: request.input,
      run: (running) =>
        withOwnership({
          runtime,
          threadId,
          controller: running.controller,
          run: (lease) => this.run({ request, running, lease }),
        }).finally(() => {
          this.running = undefined
        }),
    })
    if (request.cancel) this.running.requestStop()
    return this.running.result
  }

  private async run(args: {
    request: Request
    running: RunningTurn<T>
    lease: RuntimeLease | undefined
  }): Promise<TurnResult<T>> {
    const { request, running, lease } = args
    const { record, intake, threadId, controls, ids, tooling } = this.args
    const { controller } = running
    if (lease) record.bind({ threadId, lease })
    intake.bind(lease)
    let started = false
    try {
      const mark = await this.lifecycle.restore(lease)
      const drafts = running.opening?.map(laneDraftOf) ?? []
      running.opening = undefined
      if (drafts.length) await intake.enqueue({ drafts })
      await recoverThread({ record, ids, threadId, tooling })
      if (request.answer) await answerApproval({ answer: request.answer, threadId, record, ids })
      const state = await record.loopState({ threadId })
      const closed =
        (mark?.status === EAgentStatus.Completed &&
          mark.reply !== undefined &&
          mark.reply.seq === state.lastSeq) ||
        this.args.settledResult?.() === true
      const resume = isResumableOf(state) && !closed
      const callId = outstandingApprovalOf(state)
      if (
        !resume &&
        callId === undefined &&
        !(await intake.hasPending()) &&
        running.revision === 0
      ) {
        return await this.complete({
          running,
          inactive: true,
          outcome: { status: ETurnStatus.Idle, runId: ids.nextRunId() },
        })
      }
      if (!running.cancelled && callId !== undefined) {
        const waiting = record
          .eventsOf(threadId)
          .findLast((row) => row.type === 'approval-requested' && row.callId === callId)
        const reason =
          waiting?.type === 'approval-requested' ? waiting.reason : 'Waiting for approval'
        return await this.complete({
          running,
          inactive: true,
          outcome: {
            status: ETurnStatus.Paused,
            callId,
            reason,
            runId: waiting?.runId ?? ids.nextRunId(),
          },
        })
      }
      await this.lifecycle.save({ lease, mark: undefined })
      running.bind(lease)
      started = true
      if (running.cancelled) return await this.cancel({ running })
      this.args.resetResult?.()
      controls.begin({
        controller,
        events: record.eventsOf(threadId),
        resume: resume && !(await intake.hasPrompt()),
      })
      if (!running.pause.paused) await this.args.resolveModel()
      const outcome: TurnOutcome = running.pause.paused
        ? { status: ETurnStatus.HandoffPaused, runId: ids.nextRunId() }
        : await this.drive({ running, resume })
      if (running.cancelled) return await this.cancel({ running, outcome })
      const result = await this.complete({ running, outcome })
      await this.lifecycle.settle({ lease, result })
      return result
    } catch (error) {
      if (started && !running.cancelled) {
        await this.lifecycle.save({ lease, mark: { status: EAgentStatus.Failed } })
      }
      throw error
    } finally {
      controls.end()
      if (lease) record.bind({ threadId, lease: undefined })
      intake.bind(undefined)
    }
  }

  private async cancel({
    running,
    outcome,
  }: {
    running: RunningTurn<T>
    outcome?: TurnOutcome
  }): Promise<TurnResult<T>> {
    const interrupted =
      outcome?.status === ETurnStatus.Interrupted ? outcome : this.args.interruptedOutcome()
    await running.settleCancellation()
    return this.complete({ running, outcome: interrupted, inactive: true })
  }

  private async step(args: { running: RunningTurn<T>; resume: boolean }): Promise<TurnOutcome> {
    const {
      running: { controller, pause },
      resume,
    } = args
    try {
      return await driveThread({
        runner: this.args.runner,
        threadId: this.args.threadId,
        signal: controller.signal,
        pause,
        resume,
      })
    } catch (error) {
      if (controller.signal.aborted) return this.args.interruptedOutcome()
      throw error
    }
  }

  private async drive(args: { running: RunningTurn<T>; resume: boolean }): Promise<TurnOutcome> {
    const { running } = args
    const { intake } = this.args
    let resume = args.resume
    for (;;) {
      const outcome = await this.step({ running, resume })
      const revision = running.revision
      const stopped = this.args.controls.stopped || running.cancelled
      if (!stopped && outcome.status === ETurnStatus.Completed) {
        const more = await this.args.continueTurn?.(outcome)
        if (more !== undefined && more.length > 0) {
          this.report(outcome)
          await this.args.record.append({
            threadId: this.args.threadId,
            runId: this.args.ids.nextRunId(),
            drafts: more,
          })
          resume = false
          continue
        }
      }
      if (stopped || outcome.status !== ETurnStatus.Completed) return outcome
      if (!(await intake.hasPending()) && running.revision === revision) return outcome
      this.report(outcome)
      resume = false
    }
  }

  private report(outcome: TurnOutcome): void {
    this.args.reportTurn(outcome)
    this.args.hub.emit({ type: 'turn-end', outcome })
  }

  private async complete(args: {
    running: RunningTurn<T>
    outcome: TurnOutcome
    inactive?: boolean
  }): Promise<TurnResult<T>> {
    args.running.finishing = true
    const result = await this.args.result(args.outcome)
    try {
      return args.inactive ? result : await this.args.controls.finish(result)
    } finally {
      this.report(args.outcome)
    }
  }
}
