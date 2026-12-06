import {
  ESandboxWakeOutcome,
  foldHostState,
  initialHostState,
  toEventId,
  toRunId,
  toThreadId,
  type RecordEvent,
} from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { abortCallsWaitingOnTheWorkspace } from '../held-drain'
import type { HeldSessionDeps } from '../held-session-deps'
import type { HeldTurns } from '../held-turns'
import { EWakeWait } from '../held-wake'
import { recordHeldWake } from '../held-wake-row'
import { ELastWake, type HostTimers, type PrepareResult, type SessionRuntime } from '../ports'
import type { AppendArgs, SessionRecord } from '../record/record-adapter'

const START_MS = Date.parse('2026-12-04T14:48:47.000Z')
const THREAD = toThreadId('thread-1')

const clockOf = (): HostTimers & { advance(ms: number): void } => {
  let at = START_MS
  let due: { at: number; handler: () => void }[] = []
  return {
    now: () => at,
    setTimeout: (handler, ms) => {
      const entry = { at: at + ms, handler }
      due.push(entry)
      return entry
    },
    clearTimeout: (timer) => {
      due = due.filter((entry) => entry !== timer)
    },
    random: () => 0,
    advance: (ms) => {
      at += ms
      const ready = due.filter((entry) => entry.at <= at)
      due = due.filter((entry) => entry.at > at)
      for (const entry of ready) entry.handler()
    },
  }
}

const rigOf = () => {
  const clock = clockOf()
  const gate = new WorkspaceGate()
  const prepare = Promise.withResolvers<PrepareResult>()
  gate.arm(prepare.promise)
  const appended: AppendArgs[] = []
  const preparedBefore = foldHostState({
    state: { ...initialHostState, threadId: THREAD },
    events: [
      { type: 'workspace-prepared', id: toEventId('e-1'), seq: 1, at: '', threadId: THREAD },
    ] as RecordEvent[],
  })
  const record = {
    threadId: THREAD,
    eventCache: () => ({ hostState: () => preparedBefore }),
    append: async (args: AppendArgs) => {
      appended.push(args)
      return []
    },
  } as unknown as SessionRecord
  const deps = {
    sessionId: 'session-1',
    timers: clock,
    ids: { nextEventId: () => toEventId('7'), nextRunId: () => toRunId('run-1') },
  } as unknown as HeldSessionDeps
  const runtime = {
    workspaceGate: gate,
    sandboxWake: {
      provider: 'agent37',
      instanceId: async () => 'inst-1',
      sleptForMs: async () => undefined,
      lastWake: () => ELastWake.Pending,
      wakeStartedAtMs: () => START_MS,
    },
  } as unknown as SessionRuntime
  const recordWake = (signal = new AbortController().signal): void =>
    recordHeldWake({ deps, record, threadId: THREAD, runtime, signal })
  return { clock, appended, prepare, recordWake, runtime }
}

const flush = async (): Promise<void> => {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve()
}

describe('recording a wake a holder performs with no turn running', () => {
  it('appends the pair to the main thread once the wake lingers', async () => {
    const rig = rigOf()

    rig.recordWake()
    await flush()
    expect(rig.appended).toEqual([])

    rig.clock.advance(2_000)
    await flush()
    expect(rig.appended.map((entry) => entry.drafts.map((draft) => draft.type))).toEqual([
      ['sandbox-wake-started'],
    ])
    expect(rig.appended[0]?.threadId).toBe(THREAD)

    rig.clock.advance(60_000)
    rig.prepare.resolve({ ok: true })
    await flush()

    expect(rig.appended[1]?.drafts).toEqual([
      {
        type: 'sandbox-wake-ended',
        wakeId: 'wake-7',
        outcome: ESandboxWakeOutcome.Ready,
        durationMs: 62_000,
      },
    ])
  })

  it('writes one row for a wake a later turn joins on the same attempt', async () => {
    const rig = rigOf()

    rig.recordWake()
    rig.recordWake()
    await flush()
    rig.clock.advance(2_000)
    await flush()
    rig.prepare.resolve({ ok: true })
    await flush()

    expect(rig.appended.map((entry) => entry.drafts[0]?.type)).toEqual([
      'sandbox-wake-started',
      'sandbox-wake-ended',
    ])
  })

  it('records nothing for a workspace that prepared before it was worth showing', async () => {
    const rig = rigOf()

    rig.recordWake()
    await flush()
    rig.prepare.resolve({ ok: true })
    await flush()

    expect(rig.appended).toEqual([])
  })

  it('writes no failed end for a wake the holder abandons as it drains', async () => {
    const rig = rigOf()
    const abandonWake = new AbortController()

    rig.recordWake(abandonWake.signal)
    await flush()
    rig.clock.advance(2_000)
    await flush()
    expect(rig.appended.map((entry) => entry.drafts.map((draft) => draft.type))).toEqual([
      ['sandbox-wake-started'],
    ])

    abortCallsWaitingOnTheWorkspace({
      turns: { turnRunning: false } as unknown as HeldTurns,
      runtime: rig.runtime,
      abandonWake,
    })
    rig.prepare.resolve({ ok: false, reason: 'session session-1 closed its daemon link' })
    await flush()
    await flush()

    expect(await rig.runtime.workspaceGate?.wakeRow).toEqual({ state: EWakeWait.Aborted })
    expect(rig.appended.map((entry) => entry.drafts.map((draft) => draft.type))).toEqual([
      ['sandbox-wake-started'],
    ])
  })

  it('writes no failed end for a drain during the setup after the pod woke', async () => {
    const rig = rigOf()
    const abandonWake = new AbortController()

    rig.recordWake(abandonWake.signal)
    await flush()
    rig.clock.advance(2_000)
    await flush()
    rig.runtime.workspaceGate?.markPodUp()
    await flush()
    expect(rig.runtime.workspaceGate?.blocked).toBe(true)

    abortCallsWaitingOnTheWorkspace({
      turns: { turnRunning: false } as unknown as HeldTurns,
      runtime: rig.runtime,
      abandonWake,
    })
    rig.prepare.resolve({ ok: false, reason: 'session session-1 closed its daemon link' })
    await flush()
    await flush()

    expect(await rig.runtime.workspaceGate?.wakeRow).toEqual({ state: EWakeWait.Aborted })
    expect(rig.appended.map((entry) => entry.drafts.map((draft) => draft.type))).toEqual([
      ['sandbox-wake-started'],
      ['sandbox-wake-ended'],
    ])
  })
})
