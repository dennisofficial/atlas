import { ETurnStatus, PauseSignal, type LoopTurnRunner } from '@dltech/atlas-agent'
import {
  ETurnCause,
  GENESIS_HASH,
  chainEvents,
  chainHash,
  toRunId,
  type LogHead,
  type RecordEvent,
  type RunId,
  type ThreadId,
} from '@dltech/atlas-core'
import { ECallFailure, ECallStatus, type CallOp, type CallResult } from '@dltech/atlas-protocol'
import { ELogSeverity, LogPort, type LogEntry } from '@dltech/atlas-observability'
import { describe, expect, it } from 'bun:test'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { HeldTurns } from '../held-turns'
import type { HostTimers, SessionRuntime } from '../ports'
import { toRecordBody, type AppendBody } from '../record/append-drafts'
import { FakeLog, THREAD, AT, depsOf, fakeCacheOf } from './turn-log-fixture'

const CHECKPOINT = {
  op: 'git.checkpoint.create' as const,
  repoPath: '/work',
  ref: 'refs/atlas/checkpoints/thread-turns/1',
  keep: 50,
}

const created: CallResult = {
  status: ECallStatus.Ok,
  op: 'git.checkpoint.create',
  value: { state: 'created', repoPath: '/work', commit: 'abc123', pruned: [] },
}

const failed: CallResult = {
  status: ECallStatus.Failed,
  op: 'git.checkpoint.create',
  error: { code: ECallFailure.Internal, message: 'git packed-refs is locked' },
}

class Calls {
  readonly ops: CallOp[] = []
  readonly acked: string[] = []
  mode: 'hold' | 'ok' | 'failed' | 'throw' = 'ok'
  release: (() => void) | undefined

  invoke(args: { key: string; op: CallOp }): Promise<CallResult> {
    this.ops.push(args.op)
    if (this.mode === 'throw') return Promise.reject(new Error('this daemon has no op'))
    if (this.mode === 'failed') return Promise.resolve(failed)
    if (this.mode === 'hold') {
      return new Promise((resolve) => {
        this.release = () => resolve(created)
      })
    }
    return Promise.resolve(created)
  }

  ack(args: { key: string }): Promise<void> {
    this.acked.push(args.key)
    return Promise.resolve()
  }
}

class CollectingLog extends LogPort {
  readonly entries: LogEntry[] = []

  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

class SeqLog extends FakeLog {
  private readonly log: RecordEvent[]
  private head: LogHead

  constructor(seed: readonly RecordEvent[] = []) {
    super(THREAD, seed)
    this.log = [...seed]
    const last = seed.at(-1)
    this.head =
      last === undefined ? { seq: 0, hash: GENESIS_HASH } : { seq: last.seq, hash: chainHash(last) }
  }

  override async append(args: {
    threadId: ThreadId
    runId: RunId
    drafts: readonly AppendBody[]
  }): Promise<never[]> {
    if (this.failAppend) throw new Error('append refused')
    this.appended.push(...args.drafts)
    const events = chainEvents({
      threadId: args.threadId,
      runId: args.runId,
      epoch: 1,
      bodies: args.drafts.map(toRecordBody),
      from: this.head,
      at: AT,
    })
    this.log.push(...events)
    const last = events.at(-1)
    if (last !== undefined) this.head = { seq: last.seq, hash: chainHash(last) }
    return []
  }

  override eventCache(): ReturnType<FakeLog['eventCache']> {
    return fakeCacheOf({
      threadId: this.threadId,
      events: this.log,
      headSeq: this.head.seq,
      queued: null,
    })
  }
}

const runtimeOf = (args: { calls: Calls; gate?: WorkspaceGate | undefined }): SessionRuntime =>
  ({
    remoteCalls: args.calls,
    launchDirectory: '/work',
    ...(args.gate === undefined ? {} : { workspaceGate: args.gate }),
  }) as unknown as SessionRuntime

const runnerOf = (runTurn: LoopTurnRunner['runTurn']): LoopTurnRunner =>
  ({ runTurn, resume: runTurn }) as unknown as LoopTurnRunner

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))

const timersOf = (fireAfterMs?: number): HostTimers => ({
  now: () => Date.parse(AT),
  setTimeout: (handler, ms) => setTimeout(handler, fireAfterMs ?? ms),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  random: () => 0.5,
})

const driveOf = (args: {
  log: SeqLog
  calls: Calls
  runner: LoopTurnRunner
  gate?: WorkspaceGate | undefined
  resume?: boolean | undefined
  logPort?: CollectingLog | undefined
  turns?: HeldTurns | undefined
}): Promise<void> =>
  (
    args.turns ??
    new HeldTurns(
      depsOf({ timers: timersOf(), ...(args.logPort === undefined ? {} : { log: args.logPort }) }),
    )
  ).drive({
    runner: args.runner,
    record: args.log,
    threadId: THREAD,
    pause: new PauseSignal(),
    resume: args.resume ?? false,
    runtime: runtimeOf({ calls: args.calls, gate: args.gate }),
  })

describe('snapshot at turn start', () => {
  it('snapshots the project directory into the ref of the turn-started seq', async () => {
    const log = new SeqLog()
    const calls = new Calls()
    const runner = runnerOf(async () => {
      await log.append({
        threadId: THREAD,
        runId: toRunId('run-said'),
        drafts: [{ type: 'user-said', text: 'go', inboxId: 1 }],
      })
      return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
    })

    await driveOf({ log, calls, runner })

    expect(calls.ops).toEqual([CHECKPOINT])
    expect(calls.acked).toHaveLength(1)
    expect(log.appended.map((draft) => draft.type)).toEqual([
      'turn-started',
      'user-said',
      'turn-ended',
    ])
    expect(
      log
        .eventCache()
        .windowEvents()
        .map((event) => [event.type, event.seq]),
    ).toEqual([
      ['turn-started', 1],
      ['user-said', 2],
      ['turn-ended', 3],
    ])
  })

  it('takes no snapshot when an open turn is resumed', async () => {
    const open = {
      type: 'turn-started',
      turnId: 'turn-open',
      cause: ETurnCause.Input,
      id: 'thread-turns:1',
      seq: 1,
      threadId: THREAD,
      runId: toRunId('run-open'),
      depth: 0,
      at: AT,
      epoch: 1,
      prevHash: GENESIS_HASH,
    } as RecordEvent
    const log = new SeqLog([open])
    const calls = new Calls()
    let ran = false

    await driveOf({
      log,
      calls,
      runner: runnerOf(async () => {
        ran = true
        return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
      }),
      resume: true,
    })

    expect(ran).toBe(true)
    expect(calls.ops).toEqual([])
    expect(log.appended.map((draft) => draft.type)).toEqual(['turn-ended'])
  })

  it('still runs the turn and logs a warning when the daemon cannot snapshot', async () => {
    const log = new SeqLog()
    const calls = new Calls()
    calls.mode = 'throw'
    const logPort = new CollectingLog()
    let ran = false

    await driveOf({
      log,
      calls,
      logPort,
      runner: runnerOf(async () => {
        ran = true
        return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
      }),
    })

    expect(ran).toBe(true)
    expect(log.appended.map((draft) => draft.type)).toEqual(['turn-started', 'turn-ended'])
    expect(logPort.entries.map((entry) => entry.source)).toEqual(['holder.checkpoint'])
    expect(logPort.entries[0]?.severity).toBe(ELogSeverity.Warn)
  })

  it('logs the failure the daemon reports and keeps the turn going', async () => {
    const log = new SeqLog()
    const calls = new Calls()
    calls.mode = 'failed'
    const logPort = new CollectingLog()

    await driveOf({
      log,
      calls,
      logPort,
      runner: runnerOf(async () => ({ status: ETurnStatus.Completed, runId: toRunId('run-1') })),
    })

    expect(log.appended.at(-1)?.type).toBe('turn-ended')
    expect(logPort.entries[0]?.error).toBe('git packed-refs is locked')
  })

  it('holds a pod tool call until the snapshot settles', async () => {
    const log = new SeqLog()
    const calls = new Calls()
    calls.mode = 'hold'
    const gate = new WorkspaceGate()
    gate.arm(Promise.resolve({ ok: true }))
    const order: string[] = []
    const runner = runnerOf(async () => {
      const outcome = await gate.wait()
      order.push(outcome.state)
      return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
    })

    const driving = driveOf({ log, calls, runner, gate })
    await settle()
    expect(calls.ops).toEqual([CHECKPOINT])
    expect(order).toEqual([])

    calls.release?.()
    await driving
    expect(order).toEqual(['prepared'])
  })

  it('takes no snapshot when the workspace did not prepare', async () => {
    const log = new SeqLog()
    const calls = new Calls()
    const gate = new WorkspaceGate()
    gate.arm(Promise.resolve({ ok: false, reason: 'agent37 never answered' }))

    await driveOf({
      log,
      calls,
      gate,
      runner: runnerOf(async () => ({ status: ETurnStatus.Completed, runId: toRunId('run-1') })),
    })

    expect(calls.ops).toEqual([])
  })

  it('releases the gate when the turn stops while the snapshot hangs', async () => {
    const log = new SeqLog()
    const calls = new Calls()
    calls.mode = 'hold'
    const gate = new WorkspaceGate()
    gate.arm(Promise.resolve({ ok: true }))
    const turns = new HeldTurns(depsOf({ timers: timersOf() }))
    const outcomes: string[] = []
    const runner = runnerOf(async () => {
      turns.abort('stop')
      outcomes.push((await gate.wait()).state)
      return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
    })

    await driveOf({ log, calls, runner, gate, turns })
    await driveOf({ log, calls, runner, gate, turns })

    expect(outcomes).toEqual(['prepared', 'prepared'])
  })

  it('releases the gate after the hold deadline when the snapshot never answers', async () => {
    const log = new SeqLog()
    const calls = new Calls()
    calls.mode = 'hold'
    const gate = new WorkspaceGate()
    gate.arm(Promise.resolve({ ok: true }))
    const turns = new HeldTurns(depsOf({ timers: timersOf(1) }))
    const outcomes: string[] = []
    const runner = runnerOf(async () => {
      outcomes.push((await gate.wait()).state)
      return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
    })

    await driveOf({ log, calls, runner, gate, turns })

    expect(outcomes).toEqual(['prepared'])
  })
})
