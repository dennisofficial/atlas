import {
  ETurnStatus,
  OPERATOR_STOP_REASON,
  PauseSignal,
  type LoopTurnRunner,
  type TurnOutcome,
} from '@dltech/atlas-agent'
import { ETurnEndedBy, ETurnOutcome, toRunId } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { HeldTurns } from '../held-turns'
import { ELastWake, type PrepareResult, type SessionRuntime } from '../ports'
import { FakeLog, THREAD, depsOf } from './turn-log-fixture'

type Calls = { runs: number }

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))

const completedOf = (): TurnOutcome => ({ status: ETurnStatus.Completed, runId: toRunId('run-x') })

const completedRunner = (calls: Calls): LoopTurnRunner =>
  ({
    runTurn: async () => {
      calls.runs += 1
      return completedOf()
    },
    resume: async () => {
      calls.runs += 1
      return completedOf()
    },
  }) as unknown as LoopTurnRunner

const throwingRunner = (calls: Calls): LoopTurnRunner =>
  ({
    runTurn: async () => {
      calls.runs += 1
      throw new Error('the runner exploded')
    },
    resume: async () => {
      calls.runs += 1
      throw new Error('the runner exploded')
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
  }
}

const driveOn = (args: {
  gate: WorkspaceGate
  log: FakeLog
  runner: LoopTurnRunner
}): { held: HeldTurns; driving: Promise<void> } => {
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
    }),
  )
  const driving = held.drive({
    runner: args.runner,
    record: args.log,
    threadId: THREAD,
    pause: new PauseSignal(),
    resume: false,
    runtime: wakingRuntime(args.gate),
  })
  return { held, driving }
}

const typesIn = (log: FakeLog): string[] => log.appended.map((draft) => draft.type)

const wakeEventsAfterTurnEnd = (log: FakeLog): string[] => {
  const types = typesIn(log)
  const ended = types.lastIndexOf('turn-ended')
  if (ended === -1) return types
  return types.slice(ended + 1).filter((type) => type.startsWith('sandbox-wake'))
}

describe('a turn that leaves while the wake is still pending', () => {
  it('abandons its wake wait when the runner throws, so no wake event follows the turn end', async () => {
    const waking = gateOf()
    const log = new FakeLog()
    const calls: Calls = { runs: 0 }
    const { driving } = driveOn({ gate: waking.gate, log, runner: throwingRunner(calls) })

    const failure = await driving.then(
      () => undefined,
      (error: unknown) => error,
    )

    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toBe('the runner exploded')
    expect(calls.runs).toBe(1)
    expect(waking.gate.blocked).toBe(false)
    expect(typesIn(log).filter((type) => type === 'turn-ended')).toHaveLength(1)
    expect(wakeEventsAfterTurnEnd(log)).toEqual([])

    waking.prepare()
    await tick()

    expect(wakeEventsAfterTurnEnd(log)).toEqual([])
    expect(typesIn(log).filter((type) => type === 'turn-ended')).toHaveLength(1)
  })

  it('ends with the runner ending when a stop lands after the runner completed', async () => {
    const waking = gateOf()
    const log = new FakeLog()
    const calls: Calls = { runs: 0 }
    const { held, driving } = driveOn({ gate: waking.gate, log, runner: completedRunner(calls) })

    await tick()
    expect(calls.runs).toBe(1)

    held.abort(OPERATOR_STOP_REASON)
    await driving

    const ends = log.appended.filter((draft) => draft.type === 'turn-ended')
    expect(ends).toHaveLength(1)
    const [ended] = ends
    expect(ended).toMatchObject({ outcome: ETurnOutcome.Completed, by: ETurnEndedBy.Agent })
    expect(log.appended.some((draft) => draft.type === 'sandbox-wake-ended')).toBe(false)

    waking.prepare()
    await tick()

    expect(log.appended.filter((draft) => draft.type === 'turn-ended')).toHaveLength(1)
    expect(log.appended.some((draft) => draft.type === 'sandbox-wake-ended')).toBe(false)
  })
})
