import {
  EAgentStatus,
  EKilledBy,
  agentChoiceOf,
  finishedTurnOf,
  type AgentLost,
  type Attachment,
  type CrewRoomMember,
  EResumeOutcome,
  EResumePoint,
  INBOX_KIND_EVENT,
  inboxEventPayloadOf,
  messageOf,
  resumeMarkedDraft,
  resumePointOf,
  sameModelChoice,
  type EventBody,
  type ModelChoice,
  type RunFailure,
  type ThreadId,
} from '@dltech/atlas-core'
import type { LoopTurnRunner, TurnOutcome } from '@dltech/atlas-agent'
import { logFieldsOf } from '@dltech/atlas-observability'
import type { PodCrew, SubagentSaid, SubagentSnapshot } from '@dltech/atlas-plugin-sdk'

import type { RoleModelChoice } from '../ports'
import type { LeaseLostError, SessionRecord } from '../record/record-adapter'
import { ChildFiles } from './child-files'
import { inputCountsOf, rememberInputCounts } from './child-inputs'
import { ChildLifecycle } from './child-lifecycle'
import { childInboxOf, type ChildInbox } from './child-inbox'
import { inboxInputOf, type CrewSender } from './child-message'
import { childPortOf } from './child-port'
import { childResumeAllowed } from './child-repair'
import { childChoiceOf } from './child-model'
import {
  failureOf,
  progressOf,
  recordedFailureOf,
  runFailureOf,
  snapshotOf,
  statusOf,
  activeWorktreeSnapshotOf,
} from './child-progress'
import { childRunnerOf } from './child-runner'
import { ChildListeners } from './child-listeners'
import { hasRecordedEnding, killOpenShells, openShellsOf } from './child-shells'
import { ChildTranscript } from './child-transcript'
import { GroupRunState } from './group-run-state'
import { driveLifecycle, type DriveArgs } from './child-turns'
import { CHECKPOINT_FLUSH_CAP_MS, ECheckpointReason } from '../record/checkpoint-writer'
import {
  adoptRecordOf,
  childRecordOf,
  holdsWorktreeOf,
  seedWorktreeOf,
  settleCallsOf,
  type AdoptedChildArgs,
  type ChildRunArgs,
} from './child-record'

export type { AdoptedChildArgs, ChildRunArgs }

export type AdoptedRun = { ok: true; run: ChildRun } | { ok: false; lost: AgentLost }

type EndArgs = {
  status: EAgentStatus
  failure: string | undefined
  runFailure?: RunFailure | undefined
  killedBy: EKilledBy | undefined
}

export class ChildRun {
  readonly agentId: ThreadId
  readonly startedAt: string
  private inbox!: ChildInbox
  private readonly transcript: ChildTranscript
  private readonly files = new ChildFiles()
  private readonly lifecycle: ChildLifecycle
  private record!: SessionRecord
  private runner!: LoopTurnRunner
  private pump: Promise<void> | undefined
  private readonly listeners: ChildListeners
  private ending: EAgentStatus | undefined
  private endedAt: string | undefined
  private failure: string | undefined
  private readonly group: GroupRunState
  private awaitingAdoptSettle = false
  private settleOnly = false
  private reopened = false
  private waiting = false
  private closing = false
  private pendingEnd: EndArgs | undefined
  private readonly posts: (post: () => Promise<void>) => Promise<void>

  private constructor(
    private readonly args: ChildRunArgs,
    agentId: ThreadId,
    private model: RoleModelChoice,
    startedAt: string,
  ) {
    this.agentId = agentId
    this.startedAt = startedAt
    this.group = new GroupRunState(args.groupHold ?? ((draft) => draft))
    this.posts = args.postHold ?? ((post) => post())
    this.listeners = new ChildListeners((listener) => args.runtime.remoteCalls.onReady(listener))
    this.lifecycle = new ChildLifecycle({
      agentId,
      deps: args.deps,
      parentRecord: args.parentRecord,
      record: () => this.record,
      done: () => this.done,
    })
    this.transcript = new ChildTranscript({
      deps: args.deps,
      runtime: args.runtime,
      model: this.model,
      parentRecord: args.parentRecord,
      parentThreadId: args.parentThreadId,
      agentId,
      agentType: args.agentType,
      intent: args.intent,
      group: args.group,
      lastSeq: () => this.record.eventCache().currentHead().seq,
    })
  }

  static async open(args: ChildRunArgs): Promise<ChildRun> {
    const key = args.key
    const run = new ChildRun(
      args,
      key?.agentId ?? args.deps.ids.nextThreadId(),
      childChoiceOf({ runtime: args.runtime, agentType: args.agentType }),
      new Date(args.deps.timers.now()).toISOString(),
    )
    const onLeaseLost = (error: LeaseLostError): void => {
      run.lost(error)
    }
    await args.deps.plane.createThread({ threadId: run.agentId, sessionId: args.deps.sessionId })
    run.record = await childRecordOf({ args, agentId: run.agentId, onLeaseLost, files: run.files })
    run.inbox = childInboxOf({ deps: args.deps, record: run.record, threadId: run.agentId })
    const reopened = key !== undefined && run.record.eventCache().currentHead().seq > 0
    if (reopened)
      await settleCallsOf({ args, agentId: run.agentId, onLeaseLost, record: run.record })
    if (args.worktree !== undefined && !holdsWorktreeOf(run.record))
      await seedWorktreeOf({
        record: run.record,
        ids: args.deps.ids,
        agentId: run.agentId,
        worktree: args.worktree,
      })
    await run.transcript.spawned({
      worktree: args.worktree,
      ...(key === undefined ? {} : { callId: key.callId, stepKey: key.stepKey }),
    })
    run.reopened = reopened
    return run
  }

  static async adopt(args: AdoptedChildArgs): Promise<AdoptedRun> {
    const run = new ChildRun(
      args,
      args.agentId,
      agentChoiceOf(args.model) ??
        childChoiceOf({ runtime: args.runtime, agentType: args.agentType }),
      args.spawnedAt,
    )
    const adopted = await adoptRecordOf({
      args,
      files: run.files,
      agentId: args.agentId,
      onLeaseLost: (error) => run.lost(error),
    })
    if (!adopted.ok) return adopted
    run.record = adopted.record
    run.inbox = childInboxOf({ deps: args.deps, record: adopted.record, threadId: run.agentId })
    run.awaitingAdoptSettle = args.settled === undefined
    if (args.settled !== undefined) {
      run.ending = args.settled.status
      run.endedAt = args.settled.endedAt
    }
    return { ok: true, run }
  }

  markSettleOnly(): void {
    this.settleOnly = true
  }

  async finishAdopted(): Promise<void> {
    if (!this.awaitingAdoptSettle) return
    this.awaitingAdoptSettle = false
    await this.endSettledTurn()
  }

  async continueExisting(): Promise<void> {
    if (!this.reopened) return
    await this.endSettledTurn()
    await this.continueTurn()
  }

  get done(): Promise<void> {
    return this.pump ?? Promise.resolve()
  }

  async say(args: {
    text: string
    from?: CrewSender | undefined
    clientId?: string | undefined
    attachments?: readonly Attachment[] | undefined
  }): Promise<SubagentSaid> {
    await this.inbox.post({
      ...inboxInputOf(args),
      ...(args.clientId === undefined ? {} : { receipt: args.clientId }),
    })
    if (this.pump !== undefined) {
      this.lifecycle.messaged()
      return { queued: true, snapshot: this.snapshot() }
    }
    if (!(await this.inbox.intake.hasQueued())) return { queued: false, snapshot: this.snapshot() }
    this.begin({ restart: this.ending !== undefined })
    return { queued: false, snapshot: this.snapshot() }
  }

  async notice(event: EventBody, options: { key: string }): Promise<void> {
    if (this.pendingEnd !== undefined) {
      await this.retryPendingEnd()
      return
    }
    if (await this.isStaleShellEnding(event)) return
    await this.inbox.post({
      kind: INBOX_KIND_EVENT,
      payload: inboxEventPayloadOf({ event, clientId: options.key }),
    })
    if (this.stopInProgress()) return
    if (this.pump === undefined && !this.lifecycle.handingOff) this.begin({ resume: true })
  }

  private stopInProgress(): boolean {
    return this.lifecycle.stopping && this.ending === undefined
  }

  private async isStaleShellEnding(event: EventBody): Promise<boolean> {
    if (event.type !== 'background-shell-ended') return false
    return await hasRecordedEnding({ record: this.record, shellId: event.shellId })
  }

  private async retryPendingEnd(): Promise<void> {
    const pending = this.pendingEnd
    if (pending === undefined || this.closing || this.pump !== undefined) return
    await this.end(pending)
  }

  async continueTurn(args: { retry?: boolean; resume?: boolean } = {}): Promise<void> {
    const { agentId, record } = this
    const resume = childResumeAllowed({ agentId, record, retry: args.retry === true })
    if (this.pump !== undefined) return
    if (!resume && !(await this.inbox.intake.hasQueued())) return
    this.begin(
      args.resume === true || this.ending === undefined ? { resume: true } : { restart: true },
    )
  }

  async resume(): Promise<EResumeOutcome> {
    if (this.pump !== undefined) return EResumeOutcome.Running
    const point = resumePointOf({ events: this.record.eventCache().windowEvents() })
    if (point.kind === EResumePoint.NotResumable) return EResumeOutcome.NotResumable
    await this.record.append({
      threadId: this.agentId,
      runId: this.args.deps.ids.nextRunId(),
      drafts: [resumeMarkedDraft({ point })],
    })
    await this.continueTurn({ resume: true })
    return EResumeOutcome.Resumed
  }

  async setModel(choice: ModelChoice): Promise<void> {
    if (sameModelChoice(this.model, choice)) return
    await this.transcript.modelSet(choice)
    this.model = choice
  }

  async stop(by: EKilledBy): Promise<SubagentSnapshot> {
    const owed = this.lifecycle.stop(by)
    const snapshot = this.snapshot()
    await owed
    if (this.waiting && this.pump === undefined && !this.closing)
      await this.end({ status: EAgentStatus.Stopped, failure: undefined, killedBy: by })
    return snapshot
  }

  requestStop(by: EKilledBy): Promise<void> {
    return this.lifecycle.stop(by)
  }

  async endIdle(by: EKilledBy): Promise<void> {
    if (this.ending !== undefined || this.pump !== undefined) return
    await this.end({ status: EAgentStatus.Stopped, failure: undefined, killedBy: by })
  }

  pause(): Promise<void> {
    return this.lifecycle.pause()
  }

  handoff(): void {
    this.lifecycle.handoff()
    this.listeners.stop()
  }

  dispose(): void {
    this.listeners.stop()
  }

  isRunning(): boolean {
    return this.pump !== undefined || this.waiting
  }

  hasEnded(): boolean {
    return this.ending !== undefined
  }

  get intent(): string {
    return this.args.intent
  }

  member(): CrewRoomMember {
    return {
      agentId: this.agentId,
      agentType: this.args.agentType,
      group: this.args.group,
      running: this.group.runningForGroup,
    }
  }

  snapshot(): SubagentSnapshot {
    return snapshotOf({
      agentId: this.agentId,
      agentType: this.args.agentType,
      intent: this.args.intent,
      startedAt: this.startedAt,
      events: this.record.eventCache().windowEvents(),
      status: this.ending ?? (this.isRunning() ? EAgentStatus.Running : EAgentStatus.Stopped),
      endedAt: this.endedAt,
      worktree: activeWorktreeSnapshotOf({
        events: this.record.eventCache().loopEventsAfter(0),
        spawned: this.args.worktree,
      }),
    })
  }

  private lost(error: LeaseLostError): void {
    this.args.onLeaseLost(error)
    this.lifecycle.abortWith('handoff')
    this.listeners.stop()
  }

  port(): PodCrew {
    return childPortOf({
      say: (said) =>
        this.args.saySibling({
          ...said,
          from: { agentId: this.agentId, agentType: this.args.agentType, intent: this.args.intent },
        }),
      report: (report) => this.report(report),
    })
  }

  private begin(args: DriveArgs): void {
    if (this.settleOnly) return
    this.group.started()
    this.pump = this.drive(args).catch((error: unknown) => {
      this.args.deps.log?.error({
        source: 'holder.crew',
        message: `sub-agent ${this.agentId} faulted`,
        ...logFieldsOf({ error }),
      })
    })
  }

  private runnerOf(signal: AbortSignal): LoopTurnRunner {
    return childRunnerOf({
      deps: this.args.deps,
      runtime: this.args.runtime,
      record: this.record,
      parentThreadId: this.args.parentThreadId,
      agentId: this.agentId,
      epoch: this.args.epoch,
      model: () => this.model,
      signal,
      crew: this.port(),
      parentRecord: this.args.parentRecord,
      intake: this.inbox.intake,
      notify: (event, options) => this.notice(event, options),
      isDraining: () => this.lifecycle.handingOff,
      onFallback: (refs) => this.transcript.fellBack(refs),
    })
  }

  private listenWhileWaiting(): void {
    const listeners = this.listeners.open()
    this.runnerOf(listeners.signal)
    this.listeners.watchRestart({ listeners, onRestart: () => this.relisten() })
  }

  private relisten(): void {
    if (this.waiting && this.pump === undefined) this.listenWhileWaiting()
  }

  private async wakeIfOwed(): Promise<void> {
    if (!(await this.inbox.intake.hasQueued())) return
    if (this.pendingEnd !== undefined || this.closing || this.lifecycle.stopping) return
    if (this.waiting && this.pump === undefined && !this.lifecycle.handingOff)
      this.begin({ resume: true })
  }

  private async drive(drive: DriveArgs): Promise<void> {
    this.waiting = false
    const listeners = this.listeners.open()
    const abort = new AbortController()
    this.lifecycle.attach(abort)
    try {
      this.runner = this.runnerOf(listeners.signal)
      await driveLifecycle({
        drive,
        runner: this.runner,
        pause: this.lifecycle.pauseSignal,
        threadId: this.agentId,
        signal: abort.signal,
        stopped: () => this.lifecycle.stopping,
        restarted: (via) => this.transcript.restarted({ via }),
        owedTurn: async () => !this.lifecycle.stopping && (await this.inbox.intake.hasQueued()),
        handingOff: () => this.lifecycle.handingOff,
        reset: () => this.resetDrive(),
        settle: (outcome) => this.settle(outcome),
      })
    } catch (error) {
      await this.settleFailure(error)
    } finally {
      this.pump = undefined
      this.lifecycle.release()
      this.keepWaitingListeners(listeners)
      this.restartIfRedirected()
    }
  }

  private restartIfRedirected(): void {
    if (this.pump !== undefined || this.ending === undefined) return
    if (this.lifecycle.redirected) this.begin({ restart: true })
  }

  private keepWaitingListeners(listeners: AbortController): void {
    if (this.waiting && this.lifecycle.stopping && this.pendingEnd === undefined) {
      listeners.abort()
      this.endStoppedWhileSettling()
      return
    }
    const kept = this.listeners.release({
      listeners,
      keep: this.waiting,
      onRestart: () => this.relisten(),
    })
    if (!kept) return
    this.wakeIfOwed().catch((error: unknown) => {
      this.args.deps.log?.error({
        source: 'holder.crew',
        message: `sub-agent ${this.agentId} missed a wake`,
        ...logFieldsOf({ error }),
      })
    })
  }

  private endStoppedWhileSettling(): void {
    this.end({
      status: EAgentStatus.Stopped,
      failure: undefined,
      killedBy: this.lifecycle.killedBy ?? EKilledBy.Model,
    }).catch((error: unknown) => {
      this.args.deps.log?.error({
        source: 'holder.crew',
        message: `sub-agent ${this.agentId} could not end after its stop`,
        ...logFieldsOf({ error }),
      })
    })
  }

  private resetDrive(): void {
    this.group.started()
    this.lifecycle.reset()
    this.waiting = false
    this.pendingEnd = undefined
    this.ending = undefined
    this.endedAt = undefined
    this.failure = undefined
  }

  private async settle(outcome: TurnOutcome): Promise<void> {
    if (this.lifecycle.handingOff) return
    const status = statusOf(outcome)
    if (
      status === EAgentStatus.Finished &&
      !this.lifecycle.stopping &&
      (await this.waitsForShells())
    )
      return
    const failure = failureOf(outcome)
    const killedBy =
      status === EAgentStatus.Stopped ? (this.lifecycle.killedBy ?? EKilledBy.Model) : undefined
    await this.end({ status, failure, runFailure: runFailureOf(outcome), killedBy })
  }

  private async settleFailure(error: unknown): Promise<void> {
    if (this.lifecycle.handingOff) return
    await this.end({ status: EAgentStatus.Failed, failure: messageOf(error), killedBy: undefined })
  }

  private async endSettledTurn(): Promise<void> {
    if (!finishedTurnOf(this.record.eventCache().loopState())) return
    if (await this.waitsForShells()) {
      this.group.started()
      this.listenWhileWaiting()
      return
    }
    await this.end({ status: EAgentStatus.Finished, failure: undefined, killedBy: undefined })
  }

  private async waitsForShells(): Promise<boolean> {
    this.waiting = (await openShellsOf(this.record)).length > 0
    return this.waiting
  }

  private killsShellsOn(status: EAgentStatus): boolean {
    return (
      status === EAgentStatus.Stopped || status === EAgentStatus.Failed || this.lifecycle.stopping
    )
  }

  private async shellsOutliveEnd(args: EndArgs): Promise<boolean> {
    if (!this.killsShellsOn(args.status)) return false
    this.listeners.stop()
    const left = await killOpenShells({
      deps: this.args.deps,
      runtime: this.args.runtime,
      record: this.record,
      threadId: this.agentId,
      killedBy: args.killedBy ?? this.lifecycle.killedBy ?? EKilledBy.Unrecorded,
    })
    if (left === 0) return false
    this.pendingEnd = args
    this.waiting = true
    this.listenWhileWaiting()
    return true
  }

  private async end(args: EndArgs): Promise<void> {
    if (this.closing) return
    this.closing = true
    try {
      await this.endOnce(args)
    } finally {
      this.closing = false
    }
    this.restartIfRedirected()
  }

  private async endOnce(args: EndArgs): Promise<void> {
    this.waiting = false
    this.pendingEnd = undefined
    if (await this.shellsOutliveEnd(args)) return
    const events = this.record.eventCache().windowEvents()
    const progress = progressOf({
      events,
      filesChanged: this.files.totals(),
      lastAssistant: this.record.eventCache().loopState().lastAssistant,
    })
    const runFailure = args.runFailure ?? recordedFailureOf(events)
    this.ending = args.status
    this.endedAt = new Date(this.args.deps.timers.now()).toISOString()
    this.failure = args.failure
    const draft = this.group.ended(this.transcript.endingDraft({ progress, ...args, runFailure }))
    await this.posts(() => this.transcript.ended({ draft }))
    const checkpoint = this.record.checkpoint()
    checkpoint.request(ECheckpointReason.ChildEnd)
    await checkpoint.flush({ capMs: CHECKPOINT_FLUSH_CAP_MS })
    void rememberInputCounts({
      ...this.args.deps,
      epoch: this.args.epoch,
      counts: inputCountsOf({ threadId: this.agentId, cache: this.record.eventCache() }),
    })
  }

  private async report(args: {
    text: string
    clientId?: string | undefined
    attachments?: readonly Attachment[] | undefined
  }): Promise<SubagentSnapshot> {
    await this.posts(() => this.transcript.reported(args))
    return this.snapshot()
  }
}
