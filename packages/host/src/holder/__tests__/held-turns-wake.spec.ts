import { ETurnStatus, PauseSignal, type LoopTurnRunner } from '@dltech/atlas-agent'
import { ESandboxWakeOutcome, ETurnEndedBy, ETurnOutcome, toRunId } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { HeldTurns } from '../held-turns'
import { ELastWake, type SessionRuntime } from '../ports'
import { FakeLog, THREAD, depsOf } from './turn-log-fixture'

type Calls = { runs: number }

const runnerOf = (calls: Calls): LoopTurnRunner =>
  ({
    runTurn: async () => {
      calls.runs += 1
      return { status: ETurnStatus.Completed, runId: toRunId('run-x') }
    },
    resume: async () => {
      calls.runs += 1
      return { status: ETurnStatus.Completed, runId: toRunId('run-x') }
    },
  }) as unknown as LoopTurnRunner

const wakingRuntime = (gate: WorkspaceGate): SessionRuntime =>
  ({
    workspaceGate: gate,
    sandboxWake: {
      provider: 'agent37',
      instanceId: async () => 'inst-1',
      sleptForMs: async () => undefined,
      lastWake: () => ELastWake.Failed,
    },
  }) as unknown as SessionRuntime

const driveOn = (args: {
  runtime: SessionRuntime
  log: FakeLog
  calls: Calls
  inboxHead?: number
}) =>
  new HeldTurns(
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
    }),
  ).drive({
    runner: runnerOf(args.calls),
    record: args.log,
    threadId: THREAD,
    pause: new PauseSignal(),
    resume: false,
    runtime: args.runtime,
    inboxHead: args.inboxHead,
  })

describe('a turn on a sandbox that is waking', () => {
  it('waits for the wake, records the pair, then runs the model', async () => {
    const gate = new WorkspaceGate()
    let prepared: (result: { ok: true }) => void = () => undefined
    gate.arm(new Promise((resolve) => (prepared = resolve)))
    const log = new FakeLog()
    const calls: Calls = { runs: 0 }
    const driving = driveOn({ runtime: wakingRuntime(gate), log, calls })
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(calls.runs).toBe(0)
    expect(log.appended.map((draft) => draft.type)).toEqual([
      'turn-started',
      'sandbox-wake-started',
    ])

    prepared({ ok: true })
    await driving
    expect(calls.runs).toBe(1)
    expect(log.appended.map((draft) => draft.type)).toEqual([
      'turn-started',
      'sandbox-wake-started',
      'sandbox-wake-ended',
      'turn-ended',
    ])
  })

  it('ends the turn failed with the report and never calls the model when the wake fails', async () => {
    const gate = new WorkspaceGate()
    gate.arm(Promise.resolve({ ok: false, reason: 'agent37 never answered' }))
    const log = new FakeLog()
    const calls: Calls = { runs: 0 }
    await driveOn({ runtime: wakingRuntime(gate), log, calls })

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
    const log = new FakeLog()
    await driveOn({ runtime: wakingRuntime(gate), log, calls: { runs: 0 }, inboxHead: 12 })
    const ended = log.appended.find((draft) => draft.type === 'sandbox-wake-ended')
    expect(ended).toMatchObject({ outcome: ESandboxWakeOutcome.Failed, inboxHead: 12 })
  })

  it('runs straight away when no wake is in flight', async () => {
    const log = new FakeLog()
    const calls: Calls = { runs: 0 }
    await driveOn({ runtime: { workspaceGate: new WorkspaceGate() } as SessionRuntime, log, calls })
    expect(calls.runs).toBe(1)
    expect(log.appended.map((draft) => draft.type)).toEqual(['turn-started', 'turn-ended'])
  })
})
