import {
  isResumableOf,
  outstandingApprovalOf,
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
import { withOwnership } from './ownership'
import { driveThread, recoverThread } from './recovery'
import type { AgentRuntime, RuntimeLease } from './runtime'
import type { SdkRecord } from './store-record'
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
  controls: TurnControls<T>
  reportTurn: (outcome: TurnOutcome) => void
  result: (outcome: TurnOutcome) => Promise<TurnResult<T>>
  resolveModel: () => Promise<void>
  interruptedOutcome: () => TurnOutcome
}

type Request = { input?: SendInput; answer?: ApprovalAnswer }

type Running<T> = {
  controller: AbortController
  result: Promise<TurnResult<T>>
  finishing: boolean
  revision: number
  opening: SendInput[] | undefined
}

export class TurnDriver<T> {
  private running: Running<T> | undefined

  constructor(private readonly args: TurnDriverArgs<T>) {}

  async send(input: SendInput): Promise<TurnResult<T>> {
    const running = this.running
    if (!running) return this.start({ input })
    if (running.finishing || (running.controller.signal.aborted && this.args.controls.stopped)) {
      await running.result
      return this.send(input)
    }
    if (!running.controller.signal.aborted) {
      running.revision++
      if (running.opening) running.opening.push(input)
      else await this.args.intake.enqueue({ drafts: [laneDraftOf(input)] })
    }
    return running.result
  }

  resume(): Promise<TurnResult<T>> {
    return this.running?.result ?? this.start({})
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
    const controller = new AbortController()
    const { runtime, threadId } = this.args
    const result = Promise.resolve()
      .then(() =>
        withOwnership({
          runtime,
          threadId,
          controller,
          run: (lease) => this.run({ request, running, lease }),
        }),
      )
      .finally(() => {
        this.running = undefined
      })
    const running: Running<T> = {
      controller,
      result,
      finishing: false,
      revision: 0,
      opening: request.input === undefined ? [] : [request.input],
    }
    this.running = running
    return result
  }

  private async run(args: {
    request: Request
    running: Running<T>
    lease: RuntimeLease | undefined
  }): Promise<TurnResult<T>> {
    const { request, running, lease } = args
    const { record, intake, threadId, controls, ids, tooling } = this.args
    const { controller } = running
    if (lease) record.bind({ threadId, lease })
    intake.bind(lease)
    try {
      const drafts = running.opening?.map(laneDraftOf) ?? []
      running.opening = undefined
      if (drafts.length) await intake.enqueue({ drafts })
      await recoverThread({ record, ids, threadId, tooling })
      if (request.answer) await answerApproval({ answer: request.answer, threadId, record, ids })
      const state = await record.loopState({ threadId })
      const resume = isResumableOf(state)
      const callId = outstandingApprovalOf(state)
      if (callId !== undefined) {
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
      if (!resume && !(await intake.hasPending()) && running.revision === 0) {
        return await this.complete({
          running,
          inactive: true,
          outcome: { status: ETurnStatus.Idle, runId: ids.nextRunId() },
        })
      }
      controls.begin({
        controller,
        events: record.eventsOf(threadId),
        resume: resume && !(await intake.hasPrompt()),
      })
      await this.args.resolveModel()
      return await this.drive({ running, resume })
    } finally {
      controls.end()
      if (lease) record.bind({ threadId, lease: undefined })
      intake.bind(undefined)
    }
  }

  private async step(args: { controller: AbortController; resume: boolean }): Promise<TurnOutcome> {
    const { controller, resume } = args
    try {
      return await driveThread({
        runner: this.args.runner,
        threadId: this.args.threadId,
        signal: controller.signal,
        resume,
      })
    } catch (error) {
      if (controller.signal.aborted) return this.args.interruptedOutcome()
      throw error
    }
  }

  private async drive(args: { running: Running<T>; resume: boolean }): Promise<TurnResult<T>> {
    const { running } = args
    const { controller } = running
    const { intake } = this.args
    let resume = args.resume
    for (;;) {
      const outcome = await this.step({ controller, resume })
      if (
        outcome.status === ETurnStatus.Interrupted &&
        controller.signal.reason === OPERATOR_STOP_REASON
      ) {
        await this.recordStop(outcome.runId)
        await intake.clear()
      }
      const revision = running.revision
      if (
        this.args.controls.stopped ||
        outcome.status !== ETurnStatus.Completed ||
        (!(await intake.hasPending()) && running.revision === revision)
      ) {
        return this.complete({ running, outcome })
      }
      this.report(outcome)
      resume = false
    }
  }

  private async recordStop(runId: TurnOutcome['runId']): Promise<void> {
    const { record, threadId } = this.args
    const state = await record.loopState({ threadId })
    if (state.stoppedSincePrompt || state.empty) return
    const pending = state.pending.filter((call) => !state.parked.has(call.callId))
    await record.append({
      threadId,
      runId,
      drafts: [
        ...pending.map((call) =>
          state.dispatched.has(call.callId)
            ? {
                type: 'tool-result' as const,
                callId: call.callId,
                name: call.name,
                interrupted: true,
                error: { message: 'Stopped during execution; check the effect before retrying.' },
              }
            : {
                type: 'tool-denied' as const,
                callId: call.callId,
                name: call.name,
                interrupted: true,
                reason: 'Stopped before execution.',
              },
        ),
        { type: 'assistant-said', parts: [], interrupted: true, stopped: true },
      ],
    })
  }

  private report(outcome: TurnOutcome): void {
    this.args.reportTurn(outcome)
    this.args.hub.emit({ type: 'turn-end', outcome })
  }

  private async complete(args: {
    running: Running<T>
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
