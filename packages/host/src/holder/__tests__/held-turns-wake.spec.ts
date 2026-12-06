import {
  ETurnStatus,
  OPERATOR_STOP_REASON,
  PauseSignal,
  type LoopTurnRunner,
  type TurnOutcome,
} from '@dltech/atlas-agent'
import { ESandboxWakeOutcome, ETurnEndedBy, ETurnOutcome, toRunId } from '@dltech/atlas-core'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'
import { describe, expect, it } from 'bun:test'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { HeldTurns } from '../held-turns'
import { ELastWake, type PrepareResult, type SessionRuntime } from '../ports'
import { FakeLog, THREAD, depsOf, preparedBeforeLog } from './turn-log-fixture'

type Calls = { runs: number }

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))

const untilAborted = (signal: AbortSignal): Promise<void> =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve()
    signal.addEventListener('abort', () => resolve(), { once: true })
  })

const completedOf = (): TurnOutcome => ({ status: ETurnStatus.Completed, runId: toRunId('run-x') })

const interruptedOf = (): TurnOutcome => ({
  status: ETurnStatus.Interrupted,
  runId: toRunId('run-x'),
  committed: false,
})

const runnerOf = (args: { calls: Calls; untilStopped?: boolean | undefined }): LoopTurnRunner => {
  const turn = async (run: { signal?: AbortSignal | undefined }): Promise<TurnOutcome> => {
    args.calls.runs += 1
    if (args.untilStopped !== true) return completedOf()
    await untilAborted(run.signal ?? new AbortController().signal)
    return interruptedOf()
  }
  return { runTurn: turn, resume: turn } as unknown as LoopTurnRunner
}

const wakingRuntime = (gate: WorkspaceGate): SessionRuntime =>
  ({
    workspaceGate: gate,
    sandboxWake: {
      provider: 'agent37',
      instanceId: async () => 'inst-1',
      sleptForMs: async () => undefined,
      lastWake: () => ELastWake.Failed,
      wakeStartedAtMs: () => undefined,
    },
  }) as unknown as SessionRuntime

const gateOf = () => {
  const gate = new WorkspaceGate()
  let settle: (result: PrepareResult) => void = () => undefined
  gate.arm(
    new Promise<PrepareResult>((resolve) => {
      settle = resolve
    }),
  )
  return {
    gate,
    prepare: () => settle({ ok: true }),
    fail: (reason: string) => settle({ ok: false, reason }),
  }
}

class WakeReports extends LogPort {
  readonly entries: LogEntry[] = []

  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

const driveOn = (args: {
  runtime: SessionRuntime
  log: FakeLog
  calls: Calls
  reports?: LogPort | undefined
  inboxHead?: number | undefined
  untilStopped?: boolean | undefined
}) => {
  const held = new HeldTurns(
    depsOf({
      timers: {
        now: () => 0,
        setTimeout: (handler: () => void) => {
          queueMicrotask(handler)
          return 0
        },
        clearTimeout: () => undefined,
        random: () => 0,
      },
      ...(args.reports === undefined ? {} : { log: args.reports }),
    }),
  )
  const driving = held.drive({
    runner: runnerOf({ calls: args.calls, untilStopped: args.untilStopped }),
    record: args.log,
    threadId: THREAD,
    pause: new PauseSignal(),
    resume: false,
    runtime: args.runtime,
    ...(args.inboxHead === undefined ? {} : { inboxHead: args.inboxHead }),
  })
  return { held, driving }
}

const typesIn = (log: FakeLog): string[] => log.appended.map((draft) => draft.type)

describe('a turn on a sandbox that is waking', () => {
  it('runs the model while the workspace gate is still pending', async () => {
    const waking = gateOf()
    const log = preparedBeforeLog()
    const calls: Calls = { runs: 0 }
    const { driving } = driveOn({ runtime: wakingRuntime(waking.gate), log, calls })

    await tick()

    expect(calls.runs).toBe(1)
    expect(waking.gate.settled).toBe('pending')
    expect(typesIn(log)).toEqual(['turn-started', 'sandbox-wake-started'])

    waking.prepare()
    await driving

    expect(calls.runs).toBe(1)
    expect(typesIn(log)).toEqual([
      'turn-started',
      'sandbox-wake-started',
      'sandbox-wake-ended',
      'turn-ended',
    ])
  })

  it('ends the turn failed with the report when the wake fails under a running model', async () => {
    const waking = gateOf()
    const log = preparedBeforeLog()
    const reports = new WakeReports()
    const calls: Calls = { runs: 0 }
    const { driving } = driveOn({
      runtime: wakingRuntime(waking.gate),
      log,
      calls,
      reports,
      untilStopped: true,
    })

    await tick()
    expect(calls.runs).toBe(1)

    waking.fail('agent37 never answered')
    await driving

    const ended = log.appended.filter((draft) => draft.type === 'sandbox-wake-ended')
    expect(ended).toHaveLength(1)
    const wakeEnd = ended[0]
    if (wakeEnd?.type !== 'sandbox-wake-ended') throw new Error('expected a wake end')
    expect(wakeEnd.outcome).toBe(ESandboxWakeOutcome.Failed)
    expect(wakeEnd.report).toContain(
      'Error: the workspace failed to prepare: agent37 never answered',
    )
    const turnEnded = log.appended.find((draft) => draft.type === 'turn-ended')
    expect(turnEnded).toMatchObject({ outcome: ETurnOutcome.Failed, by: ETurnEndedBy.Host })
    expect(reports.entries.filter((entry) => entry.source === 'sandbox.wake-report')).toHaveLength(
      1,
    )
  })

  it('waits for the wake before the turn ends when the model finishes first', async () => {
    const waking = gateOf()
    const log = preparedBeforeLog()
    const calls: Calls = { runs: 0 }
    const { driving } = driveOn({ runtime: wakingRuntime(waking.gate), log, calls })
    let ended = false
    void driving.then(() => {
      ended = true
    })

    await tick()
    expect(calls.runs).toBe(1)
    expect(ended).toBe(false)
    expect(typesIn(log)).toEqual(['turn-started', 'sandbox-wake-started'])

    waking.prepare()
    await driving

    expect(ended).toBe(true)
    expect(typesIn(log)).toEqual([
      'turn-started',
      'sandbox-wake-started',
      'sandbox-wake-ended',
      'turn-ended',
    ])
  })

  it('ends a stopped turn as stopped while the wake is still in flight', async () => {
    const waking = gateOf()
    const log = preparedBeforeLog()
    const calls: Calls = { runs: 0 }
    const { held, driving } = driveOn({
      runtime: wakingRuntime(waking.gate),
      log,
      calls,
      untilStopped: true,
    })

    await tick()
    held.abort(OPERATOR_STOP_REASON)
    await driving

    expect(calls.runs).toBe(1)
    const turnEnded = log.appended.find((draft) => draft.type === 'turn-ended')
    expect(turnEnded).toMatchObject({ outcome: ETurnOutcome.Stopped, by: ETurnEndedBy.Operator })
  })

  it('ends the turn failed with the report and never calls the model when the wake already failed', async () => {
    const gate = new WorkspaceGate()
    gate.arm(Promise.resolve({ ok: false, reason: 'agent37 never answered' }))
    await tick()
    expect(gate.settled).toBe('failed')
    const log = preparedBeforeLog()
    const calls: Calls = { runs: 0 }
    await driveOn({ runtime: wakingRuntime(gate), log, calls }).driving

    expect(calls.runs).toBe(0)
    const ended = log.appended.find((draft) => draft.type === 'sandbox-wake-ended')
    if (ended?.type !== 'sandbox-wake-ended') throw new Error('expected a wake end')
    expect(ended.outcome).toBe(ESandboxWakeOutcome.Failed)
    expect(ended.report).toContain('Error: the workspace failed to prepare: agent37 never answered')
    const turnEnded = log.appended.find((draft) => draft.type === 'turn-ended')
    expect(turnEnded).toMatchObject({ outcome: ETurnOutcome.Failed, by: ETurnEndedBy.Host })
  })

  it('records the inbox head of the messages the failed turn left unconsumed', async () => {
    const gate = new WorkspaceGate()
    gate.arm(Promise.resolve({ ok: false, reason: 'agent37 never answered' }))
    await tick()
    const log = preparedBeforeLog()
    await driveOn({
      runtime: wakingRuntime(gate),
      log,
      calls: { runs: 0 },
      inboxHead: 12,
    }).driving
    const ended = log.appended.find((draft) => draft.type === 'sandbox-wake-ended')
    expect(ended).toMatchObject({ outcome: ESandboxWakeOutcome.Failed, inboxHead: 12 })
  })

  it('runs straight away when no wake is in flight', async () => {
    const log = preparedBeforeLog()
    const calls: Calls = { runs: 0 }
    await driveOn({
      runtime: { workspaceGate: new WorkspaceGate() } as SessionRuntime,
      log,
      calls,
    }).driving
    expect(calls.runs).toBe(1)
    expect(typesIn(log)).toEqual(['turn-started', 'turn-ended'])
  })
})
