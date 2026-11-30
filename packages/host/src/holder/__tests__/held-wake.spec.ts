import { ESandboxWakeOutcome, toEventId, toRunId, type IdPort } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { awaitSandboxWake, EWakeWait, WAKE_VISIBLE_AFTER_MS, wakeReportOf } from '../held-wake'
import type { HostTimers, SandboxWakeWatch } from '../ports'
import type { PrepareResult } from '../ports'
import type { AppendBody } from '../record/append-drafts'

const START_MS = Date.parse('2026-11-30T10:00:00.000Z')

type Clock = HostTimers & { advance(ms: number): void }

const clockOf = (): Clock => {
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

const idsOf = (): IdPort =>
  ({ nextEventId: () => toEventId('7'), nextRunId: () => toRunId('run-1') }) as unknown as IdPort

const deferred = <T>(): { promise: Promise<T>; settle(value: T): void } => {
  let settle: (value: T) => void = () => undefined
  const promise = new Promise<T>((resolve) => {
    settle = resolve
  })
  return { promise, settle }
}

const setup = (args: { waking: boolean }) => {
  const clock = clockOf()
  const gate = new WorkspaceGate()
  const prepare = deferred<PrepareResult>()
  const wakeSettled = deferred<void>()
  let inFlight = args.waking
  const watch: SandboxWakeWatch = {
    provider: 'agent37',
    instanceId: async () => 'inst-1',
    inFlight: () => inFlight,
    settled: wakeSettled.promise,
  }
  if (args.waking) gate.arm(prepare.promise)
  const appended: AppendBody[] = []
  const controller = new AbortController()
  const wait = () =>
    awaitSandboxWake({
      sessionId: 'session-1',
      watch,
      gate,
      signal: controller.signal,
      timers: clock,
      ids: idsOf(),
      append: async (drafts) => {
        appended.push(...drafts)
      },
    })
  const finishWake = (): void => {
    inFlight = false
    wakeSettled.settle()
  }
  return { clock, prepare, appended, controller, wait, finishWake }
}

const flush = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve()
}

describe('awaitSandboxWake', () => {
  it('records nothing when no wake is in flight', async () => {
    const rig = setup({ waking: false })
    expect(await rig.wait()).toEqual({ state: EWakeWait.Ready })
    expect(rig.appended).toEqual([])
  })

  it('records nothing for a wake that settles before it is worth showing', async () => {
    const rig = setup({ waking: true })
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS - 1)
    rig.finishWake()
    rig.prepare.settle({ ok: true })
    expect(await waiting).toEqual({ state: EWakeWait.Ready })
    expect(rig.appended).toEqual([])
  })

  it('records the pair around a wake that lingers, and holds the turn until it is ready', async () => {
    const rig = setup({ waking: true })
    let result: unknown
    const waiting = rig.wait().then((value) => {
      result = value
    })
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    expect(rig.appended).toEqual([
      {
        type: 'sandbox-wake-started',
        wakeId: 'wake-7',
        provider: 'agent37',
        instanceId: 'inst-1',
      },
    ])
    expect(result).toBeUndefined()

    rig.clock.advance(87_000)
    rig.finishWake()
    rig.prepare.settle({ ok: true })
    await waiting
    expect(result).toEqual({ state: EWakeWait.Ready })
    expect(rig.appended[1]).toEqual({
      type: 'sandbox-wake-ended',
      wakeId: 'wake-7',
      outcome: ESandboxWakeOutcome.Ready,
      durationMs: WAKE_VISIBLE_AFTER_MS + 87_000,
    })
  })

  it('ends a failed wake with the reason and a copyable report', async () => {
    const rig = setup({ waking: true })
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    rig.clock.advance(60_000)
    rig.finishWake()
    rig.prepare.settle({ ok: false, reason: 'agent37 never answered' })
    const result = await waiting
    const message = 'the workspace failed to prepare: agent37 never answered'
    expect(result).toEqual({ state: EWakeWait.Failed, message })
    expect(rig.appended[1]).toEqual({
      type: 'sandbox-wake-ended',
      wakeId: 'wake-7',
      outcome: ESandboxWakeOutcome.Failed,
      durationMs: WAKE_VISIBLE_AFTER_MS + 60_000,
      reason: message,
      report: wakeReportOf({
        sessionId: 'session-1',
        provider: 'agent37',
        instanceId: 'inst-1',
        startedAtMs: START_MS,
        endedAtMs: START_MS + WAKE_VISIBLE_AFTER_MS + 60_000,
        reason: message,
      }),
    })
  })

  it('records the whole pair for a wake that fails before it is worth showing', async () => {
    const rig = setup({ waking: true })
    const waiting = rig.wait()
    await flush()
    rig.finishWake()
    rig.prepare.settle({ ok: false, reason: 'no capacity' })
    expect((await waiting).state).toBe(EWakeWait.Failed)
    expect(rig.appended.map((draft) => draft.type)).toEqual([
      'sandbox-wake-started',
      'sandbox-wake-ended',
    ])
  })

  it('appends no end when the turn is aborted during the wake', async () => {
    const rig = setup({ waking: true })
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    rig.controller.abort()
    expect(await waiting).toEqual({ state: EWakeWait.Aborted })
    expect(rig.appended.map((draft) => draft.type)).toEqual(['sandbox-wake-started'])
  })

  it('writes the report one fact per line', () => {
    const report = wakeReportOf({
      sessionId: 's',
      provider: 'agent37',
      instanceId: undefined,
      startedAtMs: START_MS,
      endedAtMs: START_MS + 89_400,
      reason: 'boom',
    })
    expect(report.split('\n')).toEqual([
      'Sandbox wake failed',
      'Session: s',
      'Provider: agent37',
      'Instance: unknown',
      'Wake started: 2026-11-30T10:00:00.000Z',
      'Wake ended: 2026-11-30T10:01:29.400Z',
      'Waited: 89 s',
      'Error: boom',
    ])
  })
})
