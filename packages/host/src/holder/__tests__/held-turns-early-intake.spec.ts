import { ETurnStatus, PauseSignal, type LoopTurnRunner } from '@dltech/atlas-agent'
import { ETurnEndedBy, ETurnOutcome, toRunId } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { HeldTurns } from '../held-turns'
import { ELastWake, type SessionRuntime } from '../ports'
import type { AppendBody } from '../record/append-drafts'
import { FakeLog, THREAD, depsOf, preparedBeforeLog } from './turn-log-fixture'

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

const immediateTimers = {
  now: () => 0,
  setTimeout: (handler: () => void) => {
    queueMicrotask(handler)
    return 0
  },
  clearTimeout: () => undefined,
  random: () => 0,
}

type Rig = {
  log: FakeLog
  order: string[]
  drains: { count: number }
  drive(args: {
    runtime: SessionRuntime
    drain?: (() => Promise<unknown>) | undefined
  }): Promise<void>
}

const rigOf = (log: FakeLog = preparedBeforeLog()): Rig => {
  const order: string[] = []
  const drains = { count: 0 }
  const runner = {
    runTurn: async () => {
      order.push('model')
      return { status: ETurnStatus.Completed, runId: toRunId('run-x') }
    },
  } as unknown as LoopTurnRunner
  const drainedInto = async (): Promise<void> => {
    drains.count += 1
    order.push('drain')
    await log.append({
      threadId: THREAD,
      runId: toRunId('run-d'),
      drafts: [{ type: 'user-said' } as unknown as AppendBody],
    })
  }
  return {
    log,
    order,
    drains,
    drive: ({ runtime, drain }) =>
      new HeldTurns(depsOf({ timers: immediateTimers })).drive({
        runner,
        record: log,
        threadId: THREAD,
        pause: new PauseSignal(),
        resume: false,
        runtime,
        drainInput: drain === undefined ? drainedInto : drain,
      }),
  }
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))

describe('a message recorded before the sandbox wake ends', () => {
  it('says the message while the wake is pending and starts the model without waiting for it', async () => {
    const gate = new WorkspaceGate()
    let prepared: (result: { ok: true }) => void = () => undefined
    gate.arm(new Promise((resolve) => (prepared = resolve)))
    const rig = rigOf()
    const driving = rig.drive({ runtime: wakingRuntime(gate) })
    await settle()

    expect(rig.order).toEqual(['drain', 'model'])
    expect(gate.settled).toBe('pending')
    expect(rig.log.appended.map((draft) => draft.type)).toEqual([
      'turn-started',
      'user-said',
      'sandbox-wake-started',
    ])

    prepared({ ok: true })
    await driving
    expect(rig.order).toEqual(['drain', 'model'])
    expect(rig.drains.count).toBe(1)
  })

  it('starts the drain only after the turn start is recorded', async () => {
    const log = new FakeLog()
    let startRecorded: () => void = () => undefined
    const append = log.append.bind(log)
    let first = true
    log.append = async (args) => {
      if (!first) return append(args)
      first = false
      await new Promise<void>((resolve) => (startRecorded = resolve))
      return append(args)
    }
    const gate = new WorkspaceGate()
    gate.arm(new Promise(() => undefined))
    const rig = rigOf(log)
    void rig.drive({ runtime: wakingRuntime(gate) })
    await settle()
    expect(rig.drains.count).toBe(0)
    startRecorded()
    await settle()
    expect(log.appended.map((draft) => draft.type).slice(0, 2)).toEqual([
      'turn-started',
      'user-said',
    ])
  })

  it('keeps the message recorded and never calls the model when the wake fails', async () => {
    const gate = new WorkspaceGate()
    gate.arm(Promise.resolve({ ok: false, reason: 'agent37 never answered' }))
    const rig = rigOf()
    await rig.drive({ runtime: wakingRuntime(gate) })

    expect(rig.order).toEqual(['drain'])
    const types = rig.log.appended.map((draft) => draft.type)
    expect(types.slice(0, 2)).toEqual(['turn-started', 'user-said'])
    expect(rig.log.appended.find((draft) => draft.type === 'turn-ended')).toMatchObject({
      outcome: ETurnOutcome.Failed,
      by: ETurnEndedBy.Host,
    })
  })

  it('does not drain early when no wake is in flight', async () => {
    const rig = rigOf()
    await rig.drive({ runtime: { workspaceGate: new WorkspaceGate() } as SessionRuntime })
    expect(rig.drains.count).toBe(0)
    expect(rig.order).toEqual(['model'])
  })

  it('runs the model when the early drain fails while the wake is pending', async () => {
    const gate = new WorkspaceGate()
    let prepared: (result: { ok: true }) => void = () => undefined
    gate.arm(new Promise((resolve) => (prepared = resolve)))
    const rig = rigOf()
    const driving = rig.drive({
      runtime: wakingRuntime(gate),
      drain: async () => {
        throw new Error('inbox unreadable')
      },
    })
    await settle()
    expect(rig.order).toEqual(['model'])
    prepared({ ok: true })
    await driving
    expect(rig.order).toEqual(['model'])
  })
})
