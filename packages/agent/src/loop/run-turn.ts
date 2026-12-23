import {
  saidBody,
  type Attachment,
  type ThreadId,
  type EventDraft,
  type SaidFile,
  type SaidImage,
  type SaidUpload,
  type IdPort,
  type ModelPort,
} from '@dltech/atlas-core'

import type { AgentRecordPort } from '../record/agent-record.port'
import type { OnceLedger } from './once-ledger.port'
import type { AgentOutput } from './agent-output'
import { retryDepsFor } from './retry-deps'
import type { PauseSignal } from './pause-signal'
import type { PendingDrain } from './pending-intake'
import type { ExpandContext } from '../intake/pending-said'
import type { RetryDeps } from './retrying-step'
import type { SleepPrevention } from './loop-ports'
import { openTurnSpend, TURN_CRASHED, type TurnLedgerDeps } from '../ledger/record-turn-spend'
import {
  runFailureWith,
  type FailureDiagnostics,
  type NormalizeFailure,
} from '../model/run-failure'
import { recordEscapedFailure, recordRunFailure } from './recorded-failures'
import { HandoffAborted } from './retry-ledger'
import { appendResumeDrafts } from './resume-turn'
import { runTrackedTurn } from './tracked-turn'
import { trackedDepsOf } from './tracked-deps'
import type { TrackedTurnDeps } from './tracked-turn-deps'
import { ETurnStatus, type TurnOutcome } from './turn-outcome'
import { TurnRunner } from './turn-runner.port'
import type { TurnDeps } from './turn-deps'
import { withTurnPlacements } from './turn-placements'
import { ETurnEntry, type LogPort, type TracePort } from '@dltech/atlas-observability'
import { traceTurn, tracedTurnDeps } from '../trace/traced-turn-deps'
import type { FirstTokenClock } from '../trace/first-token'

export type { PendingDrain }
export type { TurnDeps, TurnEndingCall } from './turn-deps'

export class LoopTurnRunner extends TurnRunner {
  private readonly record: AgentRecordPort
  private readonly model: ModelPort
  private readonly ids: IdPort
  private readonly spend: TurnLedgerDeps | undefined
  private readonly logPort: LogPort | undefined
  private readonly retry: RetryDeps | undefined
  private readonly output: AgentOutput | undefined
  private readonly sleepPrevention: SleepPrevention | undefined
  private readonly onceLedger: OnceLedger | undefined
  private readonly tracked: TrackedTurnDeps
  private readonly normalizeFailure: NormalizeFailure
  private readonly failureDiagnostics: FailureDiagnostics | undefined
  private readonly expandContext: ExpandContext | undefined
  private readonly trace: TracePort | undefined
  private readonly firstToken: FirstTokenClock | undefined

  constructor(untraced: TurnDeps) {
    super()
    const deps = tracedTurnDeps(untraced)
    this.trace = deps.trace
    this.firstToken = deps.firstToken
    this.record = deps.record
    this.model = deps.model
    this.ids = deps.ids
    this.spend = deps.spend
    this.logPort = deps.logPort
    this.retry = deps.retry
    this.output = deps.output
    this.sleepPrevention = deps.sleepPrevention
    this.onceLedger = deps.onceLedger
    this.expandContext = deps.expandContext
    this.normalizeFailure = deps.normalizeFailure
    this.failureDiagnostics = deps.failureDiagnostics

    this.tracked = trackedDepsOf(deps)
  }

  private retryFor({ threadId }: { threadId: ThreadId }): RetryDeps | undefined {
    return retryDepsFor({
      retry: this.retry,
      output: this.output,
      logPort: this.logPort,
      diagnostics: this.failureDiagnostics,
      threadId,
    })
  }

  async say({
    threadId,
    text,
    requestId,
    images,
    files,
    uploads,
    attachments,
    context,
    signal,
    pause,
  }: {
    threadId: ThreadId
    text: string
    requestId?: string | undefined
    images?: readonly SaidImage[]
    files?: readonly SaidFile[]
    uploads?: readonly SaidUpload[]
    attachments?: readonly Attachment[]
    context?: readonly EventDraft[]
    signal?: AbortSignal
    pause?: PauseSignal
  }): Promise<TurnOutcome> {
    const held = context ?? []
    const expanded = this.expandContext?.({ text, context: held }) ?? []
    await this.record.append({
      threadId,
      runId: this.ids.nextRunId(),
      drafts: [
        ...held,
        ...expanded,
        saidBody({ text, requestId, images, files, uploads, attachments }),
      ],
    })
    return this.runTurn({
      threadId,
      ...(signal === undefined ? {} : { signal }),
      ...(pause === undefined ? {} : { pause }),
    })
  }

  async resume({
    threadId,
    signal,
    pause,
    queuedAt,
  }: {
    threadId: ThreadId
    signal?: AbortSignal
    pause?: PauseSignal
    queuedAt?: string | undefined
  }): Promise<TurnOutcome> {
    await appendResumeDrafts({
      record: this.record,
      ids: this.ids,
      threadId,
      expandContext: this.expandContext,
    })
    return this.tracedTurn({
      threadId,
      entry: ETurnEntry.Resume,
      ...(signal === undefined ? {} : { signal }),
      ...(pause === undefined ? {} : { pause }),
      ...(queuedAt === undefined ? {} : { queuedAt }),
    })
  }

  runTurn({
    threadId,
    signal,
    pause,
    queuedAt,
  }: {
    threadId: ThreadId
    signal?: AbortSignal
    pause?: PauseSignal
    queuedAt?: string | undefined
  }): Promise<TurnOutcome> {
    return this.tracedTurn({
      threadId,
      entry: ETurnEntry.Start,
      ...(signal === undefined ? {} : { signal }),
      ...(pause === undefined ? {} : { pause }),
      ...(queuedAt === undefined ? {} : { queuedAt }),
    })
  }

  private tracedTurn({
    threadId,
    entry,
    signal,
    pause,
    queuedAt,
  }: {
    threadId: ThreadId
    entry: ETurnEntry
    signal?: AbortSignal
    pause?: PauseSignal
    queuedAt?: string | undefined
  }): Promise<TurnOutcome> {
    return traceTurn({
      trace: this.trace,
      model: this.model,
      record: this.record,
      threadId,
      entry,
      ...(queuedAt === undefined ? {} : { queuedAt }),
      ...(this.firstToken === undefined ? {} : { firstToken: this.firstToken }),
      run: () =>
        this.runTracedTurn({
          threadId,
          ...(signal === undefined ? {} : { signal }),
          ...(pause === undefined ? {} : { pause }),
        }),
    })
  }

  private async runTracedTurn({
    threadId,
    signal,
    pause,
  }: {
    threadId: ThreadId
    signal?: AbortSignal
    pause?: PauseSignal
  }): Promise<TurnOutcome> {
    const runId = this.ids.nextRunId()
    const spend = openTurnSpend({ ...(this.spend ?? {}), model: this.model.identity })
    let status: string = TURN_CRASHED
    let failureKind: string | undefined
    const releaseSleepAssertion = this.sleepPrevention?.acquire()

    try {
      const { record, modelContext, uploads, trace } = this.tracked
      const outcome = await withTurnPlacements(
        { record, modelContext, uploads, trace, threadId, runId, signal, pause },
        (placements) =>
          runTrackedTurn(
            { ...this.tracked, retry: this.retryFor({ threadId }) },
            {
              threadId,
              runId,
              spend,
              placements,
              ...(signal === undefined ? {} : { signal }),
              ...(pause === undefined ? {} : { pause }),
            },
          ),
      )
      status = outcome.status
      if (outcome.status === ETurnStatus.Failed) {
        const failure = runFailureWith({
          normalize: this.normalizeFailure,
          message: outcome.message,
          cause: outcome.cause,
          providerId: this.model.identity.id,
          modelId: this.model.identity.modelId,
        })
        failureKind = failure.kind
        await recordRunFailure({ record: this.record, threadId, runId, failure })
        return { ...outcome, failure }
      }
      return outcome
    } catch (error) {
      if (error instanceof HandoffAborted) {
        status = ETurnStatus.HandoffPaused
        return { status: ETurnStatus.HandoffPaused, runId }
      }
      const failure = await recordEscapedFailure({
        record: this.record,
        threadId,
        runId,
        error,
        identity: this.model.identity,
        normalizeFailure: this.normalizeFailure,
      })
      failureKind = failure.kind
      throw error
    } finally {
      releaseSleepAssertion?.()
      await spend.settle({
        threadId,
        runId,
        status,
        ...(failureKind === undefined ? {} : { failureKind }),
      })
    }
  }
}
