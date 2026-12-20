import { isResumableOf, outstandingApprovalOf } from '@dltech/atlas-core'
import { ETurnStatus, OPERATOR_STOP_REASON, type TurnOutcome } from '@dltech/atlas-agent'
import { answerApproval, type ApprovalAnswer } from './approvals'
import { laneDraftOf } from './lanes'
import { EAgentStatus, type AgentStatus } from './lifecycle'
import { withOwnership } from './ownership'
import { recoverThread } from './recovery'
import { RunningTurn } from './running-turn'
import { RuntimeBusyError, type RuntimeLease } from './runtime'
import { ThreadLifecycle } from './thread-lifecycle'
import { TurnContinuation } from './turn-continuation'
import { TurnInbox } from './turn-inbox'
import { TurnSettler } from './turn-settler'
import { withSpend } from './turn-error'
import type { SendInput, TurnResult } from './types'
import type { TurnDriverArgs } from './turn-driver-types'

export type { TurnDriverArgs } from './turn-driver-types'

type Request = { inputs: readonly SendInput[]; answer?: ApprovalAnswer; cancel?: boolean }

export class TurnDriver<T> {
  private running: RunningTurn<T> | undefined
  private readonly lifecycle: ThreadLifecycle
  private readonly inbox: TurnInbox<T>
  private readonly continuation: TurnContinuation<T>
  private readonly settler: TurnSettler<T>
  private readonly fail = (error: unknown): void => this.settler.reportFailure({ error })

  constructor(private readonly args: TurnDriverArgs<T>) {
    this.lifecycle = new ThreadLifecycle(args)
    this.settler = new TurnSettler({
      runner: args.runner,
      hub: args.hub,
      threadId: args.threadId,
      ids: args.ids,
      controls: args.controls,
      reportTurn: args.reportTurn,
      result: args.result,
      turnSpend: args.turnSpend,
      interruptedOutcome: args.interruptedOutcome,
    })
    this.continuation = new TurnContinuation<T>({
      start: (inputs) => this.start({ inputs }),
      enqueue: (inputs) => this.args.intake.enqueue({ drafts: inputs.map(laneDraftOf) }),
      unread: () => this.args.intake.hasPending(),
      clear: (running) => this.release(running),
      reportFailure: this.fail,
    })
    this.inbox = new TurnInbox({
      runtime: args.runtime,
      intake: args.intake,
      controls: args.controls,
      running: () => this.running,
      start: (inputs) => this.start({ inputs }),
    })
  }

  deliver(input: SendInput): Promise<unknown> {
    return this.inbox.deliver(input)
  }
  deliverIntoRunning(input: SendInput): Promise<boolean> {
    return this.inbox.deliverIntoRunning(input)
  }
  busy(): boolean {
    return this.inbox.busy()
  }
  send(input: SendInput): Promise<TurnResult<T>> {
    return this.inbox.send(input)
  }
  async resume(): Promise<TurnResult<T>> {
    const running = this.running
    if (running === undefined) return this.start({ inputs: [] })
    if (!running.finishing) return running.result
    await running.settling
    return this.resume()
  }

  async status(): Promise<AgentStatus> {
    return (await this.snapshot()).status
  }
  snapshot() {
    const running = this.running
    return this.lifecycle.snapshot({
      opening: running?.opening !== undefined,
      active: running !== undefined && !running.finishing,
      stopping: running !== undefined && !running.finishing && running.cancelled,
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
      await this.start({ inputs: [], cancel: true })
    }
    return this.status()
  }

  async respondToApproval(answer: ApprovalAnswer): Promise<TurnResult<T>> {
    if (this.running) await this.running.settling
    if (this.running) throw new Error('Cannot answer an approval during another turn')
    return this.start({ inputs: [], answer })
  }
  interrupt(): void {
    this.running?.controller.abort(OPERATOR_STOP_REASON)
  }
  private release(running: RunningTurn<T>): void {
    if (this.running !== running) return
    this.running = undefined
    const leftover = running.gate.takeDeferred()
    if (leftover.length === 0) return
    void this.args.intake.enqueue({ drafts: leftover.map(laneDraftOf) }).catch(this.fail)
  }
  private start(request: Request): Promise<TurnResult<T>> {
    return this.launch(request).result
  }
  private launch(request: Request): RunningTurn<T> {
    const { hub } = this.args
    const running = new RunningTurn<T>({
      inputs: request.inputs,
      lifecycle: this.lifecycle,
      enqueue: (input) => {
        void this.args.intake.enqueue({ drafts: [laneDraftOf(input)] }).catch(this.fail)
      },
      run: (turn) =>
        this.own({ request, running: turn }).then((result) => {
          turn.settledResult = result
          return result
        }),
    })
    if (request.cancel === true) running.requestStop()
    this.running = running
    const stopCounting = hub.on('step-start', () => {
      running.modelSteps += 1
    })
    const settle = (failed: boolean): Promise<void> => {
      stopCounting()
      return this.continuation.settle(running, failed)
    }
    running.settling = running.result.then(
      () => settle(false),
      () => settle(true),
    )
    return running
  }

  private async own(args: { request: Request; running: RunningTurn<T> }): Promise<TurnResult<T>> {
    try {
      return await withOwnership({
        runtime: this.args.runtime,
        threadId: this.args.threadId,
        controller: args.running.controller,
        run: (lease) => this.run({ request: args.request, running: args.running, lease }),
      })
    } catch (error) {
      if (error instanceof RuntimeBusyError) throw error
      if (!args.running.settled) this.settler.reportFailure({ error, running: args.running })
      throw error
    }
  }

  private async run(args: {
    request: Request
    running: RunningTurn<T>
    lease: RuntimeLease | undefined
  }): Promise<TurnResult<T>> {
    const { request, running, lease } = args
    const { record, intake, threadId, controls, ids } = this.args
    const { controller } = running
    if (lease) record.bind({ threadId, lease })
    intake.bind(lease)
    running.spendMark = this.args.beginSpend()
    let started = false
    try {
      const mark = await this.lifecycle.restore(lease)
      const drafts = running.opening?.map(laneDraftOf) ?? []
      running.opening = undefined
      if (drafts.length) await intake.enqueue({ drafts })
      await recoverThread({ record, ids, threadId, tooling: this.args.tooling })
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
        running.gate.revision === 0
      ) {
        return await this.settler.complete({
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
        return await this.settler.complete({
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
      if (running.cancelled) return await this.settler.cancel({ running })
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
      if (running.cancelled) return await this.settler.cancel({ running, outcome })
      const result = await this.settler.complete({ running, outcome })
      await this.lifecycle.settle({ lease, result })
      return result
    } catch (error) {
      running.gate.close()
      if (!running.settled) {
        withSpend({ error, spend: this.args.turnSpend(running.spendMark) })
        this.settler.reportFailure({ error, running })
      }
      if (started && !running.cancelled) {
        await this.lifecycle.save({ lease, mark: { status: EAgentStatus.Failed } })
      }
      throw error
    } finally {
      running.gate.close()
      controls.end()
      if (lease) record.bind({ threadId, lease: undefined })
      intake.bind(undefined)
    }
  }

  private async drive(args: { running: RunningTurn<T>; resume: boolean }): Promise<TurnOutcome> {
    const { running } = args
    const { intake } = this.args
    let resume = args.resume
    for (;;) {
      const outcome = await this.settler.step({ running, resume })
      const stopped = this.args.controls.stopped || running.cancelled
      if (!stopped && outcome.status === ETurnStatus.Completed) {
        const more = await this.args.continueTurn?.(outcome)
        if (more !== undefined && more.length > 0) {
          await this.args.record.append({
            threadId: this.args.threadId,
            runId: this.args.ids.nextRunId(),
            drafts: more,
          })
          resume = false
          continue
        }
      }
      if (stopped || outcome.status !== ETurnStatus.Completed) {
        running.gate.close()
        return outcome
      }
      const revision = running.gate.revision
      if (!(await intake.hasPending()) && running.gate.revision === revision) {
        running.gate.close()
        return outcome
      }
      resume = false
    }
  }
}
