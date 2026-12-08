import {
  ETurnStatus,
  type AgentOutput,
  type LoopTurnRunner,
  type PauseSignal,
} from '@dltech/atlas-agent'
import {
  ETurnCause,
  openTurnOfState,
  preparedBeforeOfState,
  turnNotifyFactsOfState,
  type Event,
  type RunId,
  type ThreadId,
} from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'

import { drainInputBeforeWake, type DrainInput } from './held-early-intake'
import { announceTurnEndOf, notifyTurnOf, turnNotifyRowOf } from './held-turn-notify'
import { abandonTurnWake, startTurnWake, type SettledWake, type TurnWake } from './held-turn-wake'
import { EWakeWait, wakeEndingOf } from './held-wake'
import type { SessionRuntime } from './ports'
import { turnEndDraftsFrom } from './turn-end-drafts'
import { liveOutputOf } from './live-output'
import type { HeldSessionDeps } from './held-session-deps'
import { beginTurnCheckpoint } from './turn-checkpoint'
import type { AppendBody } from './record/append-drafts'
import type { CheckpointWriter } from './record/checkpoint-writer'
import { ECheckpointReason } from './record/checkpoint-writer'
import type { RecordCache } from './record/record-cache'
import {
  ETurnAborted,
  FAILED_BY_HOST,
  turnAbortedOf,
  turnEndingOf,
  type TurnEnding,
} from './turn-boundary'

export type TurnLog = {
  threadId: ThreadId
  append(args: {
    threadId: ThreadId
    runId: RunId
    drafts: readonly AppendBody[]
  }): Promise<Event[]>
  eventCache(): Pick<
    RecordCache,
    'windowEvents' | 'hostState' | 'currentHead' | 'queuedSince' | 'ready' | 'loopState'
  >
  checkpoint?(): Pick<CheckpointWriter, 'request'>
}

type StartedTurn = { turnId: string; recorded: Promise<void>; newTurn: boolean }

export class HeldTurns {
  private turnAbort: AbortController | undefined
  private turnAborted = ETurnAborted.Other
  turnRunning = false
  onTurnEnd: (() => void | Promise<void>) | undefined
  onTurnStart: (() => void) | undefined

  constructor(private readonly deps: HeldSessionDeps) {}

  abort(reason?: unknown): void {
    this.turnAborted = turnAbortedOf(reason)
    this.turnAbort?.abort(reason)
  }

  async drive(args: {
    runner: LoopTurnRunner
    record: TurnLog
    threadId: ThreadId
    pause: PauseSignal
    resume: boolean
    runtime?: SessionRuntime | undefined
    queuedAt?: string | undefined
    inboxHead?: number | undefined
    drainInput?: DrainInput | undefined
  }): Promise<void> {
    this.turnAborted = ETurnAborted.Other
    const turnAbort = new AbortController()
    this.turnAbort = turnAbort
    this.turnRunning = true
    let turnId: string | undefined
    let started: StartedTurn | undefined
    let wake: TurnWake | undefined
    try {
      started = this.startTurn({ record: args.record, resume: args.resume })
      turnId = started.turnId
      this.reportTurnStarted()
      beginTurnCheckpoint({ deps: this.deps, started, drive: args, signal: turnAbort.signal })
      await drainInputBeforeWake({
        sessionId: this.deps.sessionId,
        runtime: args.runtime,
        drain: args.drainInput,
        turnStarted: started.recorded,
        log: this.deps.log,
      })
      wake = startTurnWake({
        wake: {
          sessionId: this.deps.sessionId,
          threadId: args.threadId,
          trace: args.runtime?.trace,
          watch: args.runtime?.sandboxWake,
          gate: args.runtime?.workspaceGate,
          preparedBefore: preparedBeforeOfState(args.record.eventCache().hostState()),
          signal: turnAbort.signal,
          timers: this.deps.timers,
          ids: this.deps.ids,
          inboxHead: args.inboxHead,
          append: (drafts) => this.appendQuietly({ record: args.record, drafts }),
          log: this.deps.log,
        },
        abortTurn: (reason) => this.abortForWake({ turn: turnAbort, reason }),
      })
      if (!wake.inFlight) {
        const woke = await wake.settled
        if (woke.state !== EWakeWait.Ready) {
          await started.recorded
          await this.endTurn({ record: args.record, turnId, ending: this.wakeEndingOf(woke) })
          return
        }
      }
      const run = {
        threadId: args.threadId,
        signal: turnAbort.signal,
        pause: args.pause,
        ...(args.queuedAt === undefined ? {} : { queuedAt: args.queuedAt }),
      }
      const outcome = args.resume ? await args.runner.resume(run) : await args.runner.runTurn(run)
      await started.recorded
      const woke = await wake.settled
      if (woke.state === EWakeWait.Failed) {
        await this.endTurn({ record: args.record, turnId, ending: this.wakeEndingOf(woke) })
        return
      }
      await this.endTurn({
        record: args.record,
        turnId,
        ending: turnEndingOf({ outcome, aborted: this.turnAborted }),
      })
      if (outcome.status === ETurnStatus.Parked) {
        notifyTurnOf({
          deps: this.deps,
          record: args.record,
          ending: null,
          facts: turnNotifyFactsOfState(args.record.eventCache().hostState()),
        })
      }
    } catch (error) {
      if (turnId !== undefined) {
        await started?.recorded
        await abandonTurnWake({ wake, turn: turnAbort })
        await this.endTurn({ record: args.record, turnId, ending: FAILED_BY_HOST })
      }
      throw error
    } finally {
      await this.settleTurnEnd()
      this.turnRunning = false
      this.turnAbort = undefined
    }
  }

  private abortForWake(args: { turn: AbortController; reason: string }): void {
    if (this.turnAbort !== args.turn) return
    if (args.turn.signal.aborted) return
    this.abort(args.reason)
  }

  private wakeEndingOf(woke: SettledWake): TurnEnding | null {
    return wakeEndingOf({ woke, aborted: this.turnAborted, runId: this.deps.ids.nextRunId() })
  }

  private async appendQuietly(args: {
    record: TurnLog
    drafts: readonly AppendBody[]
  }): Promise<void> {
    try {
      await args.record.append({
        threadId: args.record.threadId,
        runId: this.deps.ids.nextRunId(),
        drafts: args.drafts,
      })
    } catch (error) {
      this.deps.log?.warn({
        source: 'holder.turn',
        message: `recording the sandbox wake on ${this.deps.sessionId} failed`,
        ...logFieldsOf({ error }),
      })
    }
  }

  private reportTurnStarted(): void {
    try {
      this.onTurnStart?.()
    } catch (error) {
      this.deps.log?.warn({
        source: 'holder.turn',
        message: `starting the observations of a turn on ${this.deps.sessionId} failed`,
        ...logFieldsOf({ error }),
      })
    }
  }

  private async settleTurnEnd(): Promise<void> {
    try {
      await this.onTurnEnd?.()
    } catch (error) {
      this.deps.log?.warn({
        source: 'holder.turn',
        message: `the work after the turn on ${this.deps.sessionId} failed`,
        ...logFieldsOf({ error }),
      })
    }
  }

  liveOutput(args: { headSeq: () => number; epoch: number }): AgentOutput {
    return liveOutputOf({
      bus: this.deps.bus,
      liveKey: this.deps.sessionId,
      timers: this.deps.timers,
      headSeq: args.headSeq,
      epoch: args.epoch,
    })
  }

  private startTurn(args: { record: TurnLog; resume: boolean }): StartedTurn {
    const open = openTurnOfState(args.record.eventCache().hostState())
    if (open !== null) return { turnId: open.turnId, recorded: Promise.resolve(), newTurn: false }
    const turnId = `turn-${String(this.deps.ids.nextEventId())}`
    const recorded = args.record
      .append({
        threadId: args.record.threadId,
        runId: this.deps.ids.nextRunId(),
        drafts: [
          {
            type: 'turn-started',
            turnId,
            cause: args.resume ? ETurnCause.Resume : ETurnCause.Input,
          },
        ],
      })
      .catch((error: unknown): void => {
        this.deps.log?.warn({
          source: 'holder.turn',
          message: `recording the start of turn ${turnId} on ${this.deps.sessionId} failed`,
          ...logFieldsOf({ error }),
        })
      })
      .then(() => undefined)
    return { turnId, recorded, newTurn: true }
  }

  private async endTurn(args: {
    record: TurnLog
    turnId: string
    ending: TurnEnding | null
  }): Promise<void> {
    if (args.ending === null) return
    const cache = args.record.eventCache()
    const facts = turnNotifyFactsOfState(cache.hostState())
    try {
      await args.record.append({
        threadId: args.record.threadId,
        runId: this.deps.ids.nextRunId(),
        drafts: await turnEndDraftsFrom({
          cache,
          turnId: args.turnId,
          ending: args.ending,
          notify: turnNotifyRowOf(facts),
        }),
      })
    } catch (error) {
      this.deps.log?.warn({
        source: 'holder.turn',
        message: `recording the end of turn ${args.turnId} on ${this.deps.sessionId} failed`,
        ...logFieldsOf({ error }),
      })
      return
    }
    announceTurnEndOf({ deps: this.deps, ...args, ending: args.ending, facts })
    args.record.checkpoint?.().request(ECheckpointReason.TurnEnd)
    this.reportTurnEnded({ record: args.record })
  }

  private reportTurnEnded(args: { record: TurnLog }): void {
    const turnEnded = this.deps.turnEnded
    if (turnEnded === undefined) return
    void turnEnded({
      sessionId: this.deps.sessionId,
      threadId: args.record.threadId,
    }).catch((error: unknown) => {
      this.deps.log?.warn({
        source: 'holder.turn',
        message: `reporting the end of the turn on ${this.deps.sessionId} failed`,
        ...logFieldsOf({ error }),
      })
    })
  }
}
