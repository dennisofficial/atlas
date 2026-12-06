import { ESandboxWakeFailure, ESandboxWakeOutcome, ESandboxWakeStage } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { EWakeWait, SLEEP_AGE_WAIT_MS, WAKE_VISIBLE_AFTER_MS, wakeReportOf } from '../held-wake'
import { ELastWake, type PrepareResult } from '../ports'
import type { AppendBody } from '../record/append-drafts'
import { flush, setup, START_MS } from './held-wake-rig'

const failedEndOf = async (result: PrepareResult): Promise<AppendBody> => {
  const rig = setup({ waking: true })
  const waiting = rig.wait()
  await flush()
  rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
  await flush()
  rig.finishWake(ELastWake.Failed)
  rig.settle(result)
  await waiting
  const end = rig.appended[1]
  if (end === undefined) throw new Error('expected a wake end')
  return end
}

describe('awaitSandboxWake', () => {
  it('records nothing when the gate is prepared', async () => {
    const rig = setup({ waking: false })
    expect(await rig.wait()).toEqual({ state: EWakeWait.Ready })
    expect(rig.appended).toEqual([])
  })

  it('records nothing for a wake that settles before it is worth showing', async () => {
    const rig = setup({ waking: true })
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS - 1)
    rig.finishWake(ELastWake.Ok)
    rig.settle({ ok: true })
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
        wakeStartedAt: new Date(START_MS).toISOString(),
      },
    ])
    expect(result).toBeUndefined()

    rig.clock.advance(87_000)
    rig.finishWake(ELastWake.Ok)
    rig.settle({ ok: true })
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
    rig.finishWake(ELastWake.Failed)
    rig.settle({ ok: false, reason: 'agent37 never answered' })
    const result = await waiting
    const message = 'the workspace failed to prepare: agent37 never answered'
    expect(result).toEqual({ state: EWakeWait.Failed, message })
    expect(rig.appended[1]).toEqual({
      type: 'sandbox-wake-ended',
      wakeId: 'wake-7',
      outcome: ESandboxWakeOutcome.Failed,
      durationMs: WAKE_VISIBLE_AFTER_MS + 60_000,
      reason: message,
      stage: ESandboxWakeStage.Wake,
      failure: ESandboxWakeFailure.Error,
      report: wakeReportOf({
        stage: ESandboxWakeStage.Wake,
        sessionId: 'session-1',
        provider: 'agent37',
        instanceId: 'inst-1',
        startedAtMs: START_MS,
        endedAtMs: START_MS + WAKE_VISIBLE_AFTER_MS + 60_000,
        reason: message,
      }),
    })
  })

  it('counts a joined wake from the provider wake start, not the turn join', async () => {
    const wakeStartMs = START_MS - 120_000
    const rig = setup({ waking: true, wakeStartedAtMs: wakeStartMs })
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    expect(rig.appended[0]).toMatchObject({
      wakeStartedAt: new Date(wakeStartMs).toISOString(),
    })
    rig.clock.advance(60_000)
    rig.finishWake(ELastWake.Failed)
    rig.settle({ ok: false, reason: 'agent37 never answered' })
    const result = await waiting
    const message = 'the workspace failed to prepare: agent37 never answered'
    expect(result).toEqual({ state: EWakeWait.Failed, message })
    expect(rig.appended[1]).toEqual({
      type: 'sandbox-wake-ended',
      wakeId: 'wake-7',
      outcome: ESandboxWakeOutcome.Failed,
      durationMs: 180_000 + WAKE_VISIBLE_AFTER_MS,
      reason: message,
      stage: ESandboxWakeStage.Wake,
      failure: ESandboxWakeFailure.Error,
      report: wakeReportOf({
        stage: ESandboxWakeStage.Wake,
        sessionId: 'session-1',
        provider: 'agent37',
        instanceId: 'inst-1',
        startedAtMs: wakeStartMs,
        endedAtMs: START_MS + WAKE_VISIBLE_AFTER_MS + 60_000,
        reason: message,
      }),
    })
    const end = rig.appended[1]
    if (end?.type !== 'sandbox-wake-ended') throw new Error('expected a wake end')
    expect(end.report?.split('\n')).toContain('Waited: 182 s')
  })

  it('records the whole pair for a wake that fails before it is worth showing', async () => {
    const rig = setup({ waking: true })
    const waiting = rig.wait()
    await flush()
    rig.finishWake(ELastWake.Failed)
    rig.settle({ ok: false, reason: 'no capacity' })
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

  it('records a failed pair at once, with no model call, when the gate failed before the turn', async () => {
    const rig = setup({ inboxHead: 6, lastWake: ELastWake.Failed })
    rig.settle({ ok: false, reason: 'no capacity' })
    await flush()
    expect(rig.gate.settled).toBe('failed')
    const result = await rig.wait()
    expect(result).toEqual({
      state: EWakeWait.Failed,
      message: 'the workspace failed to prepare: no capacity',
    })
    expect(rig.appended.map((draft) => draft.type)).toEqual([
      'sandbox-wake-started',
      'sandbox-wake-ended',
    ])
    expect(rig.appended[1]).toMatchObject({
      outcome: ESandboxWakeOutcome.Failed,
      inboxHead: 6,
      stage: ESandboxWakeStage.Wake,
    })
  })

  it('records the pair for a gate that retryWake re-armed after a failure', async () => {
    const rig = setup()
    rig.settle({ ok: false, reason: 'no capacity' })
    await flush()
    rig.rearm()
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    expect(rig.appended.map((draft) => draft.type)).toEqual(['sandbox-wake-started'])
    rig.finishWake(ELastWake.Ok)
    rig.settle({ ok: true })
    expect(await waiting).toEqual({ state: EWakeWait.Ready })
    expect(rig.appended.map((draft) => draft.type)).toEqual([
      'sandbox-wake-started',
      'sandbox-wake-ended',
    ])
    expect(rig.appended[1]).toMatchObject({ outcome: ESandboxWakeOutcome.Ready })
  })

  it('records nothing for a re-armed gate that prepares before it is worth showing', async () => {
    const rig = setup()
    rig.settle({ ok: false, reason: 'no capacity' })
    await flush()
    rig.rearm()
    const waiting = rig.wait()
    await flush()
    rig.settle({ ok: true })
    expect(await waiting).toEqual({ state: EWakeWait.Ready })
    expect(rig.appended).toEqual([])
  })

  it('still proceeds when the instance id never resolves', async () => {
    const rig = setup({ instanceId: () => new Promise<string | undefined>(() => undefined) })
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    expect(rig.appended).toEqual([
      {
        type: 'sandbox-wake-started',
        wakeId: 'wake-7',
        provider: 'agent37',
        wakeStartedAt: new Date(START_MS).toISOString(),
      },
    ])
    rig.finishWake(ELastWake.Ok)
    rig.settle({ ok: true })
    expect(await waiting).toEqual({ state: EWakeWait.Ready })
  })

  it('names the setup stage when the wake itself succeeded and the prepare failed', async () => {
    const rig = setup({ inboxHead: 2 })
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    rig.finishWake(ELastWake.Ok)
    rig.settle({ ok: false, reason: 'git clone failed' })
    expect((await waiting).state).toBe(EWakeWait.Failed)
    const end = rig.appended[1]
    if (end?.type !== 'sandbox-wake-ended') throw new Error('expected a wake end')
    expect(end.stage).toBe(ESandboxWakeStage.Setup)
    expect(end.report?.split('\n')[0]).toBe('Sandbox setup failed')
  })

  it('says how long the sandbox slept while it wakes, and in its failed report', async () => {
    const sleptForMs = 7 * 3_600_000 + 26 * 60_000
    const rig = setup({ waking: true, sleptForMs: async () => sleptForMs })
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    expect(rig.appended[0]).toEqual({
      type: 'sandbox-wake-started',
      wakeId: 'wake-7',
      provider: 'agent37',
      instanceId: 'inst-1',
      sleptForMs,
      wakeStartedAt: new Date(START_MS).toISOString(),
    })
    rig.clock.advance(60_000)
    rig.finishWake(ELastWake.Failed)
    rig.settle({ ok: false, reason: 'agent37 never answered' })
    await waiting
    const end = rig.appended[1]
    if (end?.type !== 'sandbox-wake-ended') throw new Error('expected a wake end')
    expect(end.report?.split('\n')).toContain('Slept: 7 h 26 min')
  })

  it('still shows the wake when the sleep age fails or never arrives', async () => {
    for (const sleptForMs of [
      async (): Promise<number | undefined> => {
        throw new Error('no instance')
      },
      async (): Promise<number | undefined> => new Promise(() => undefined),
    ]) {
      const rig = setup({ waking: true, sleptForMs })
      const waiting = rig.wait()
      await flush()
      rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
      await flush()
      rig.clock.advance(SLEEP_AGE_WAIT_MS)
      await flush()
      expect(rig.appended).toEqual([
        {
          type: 'sandbox-wake-started',
          wakeId: 'wake-7',
          provider: 'agent37',
          instanceId: 'inst-1',
          wakeStartedAt: new Date(START_MS).toISOString(),
        },
      ])
      rig.finishWake(ELastWake.Ok)
      rig.settle({ ok: true })
      expect(await waiting).toEqual({ state: EWakeWait.Ready })
    }
  })

  it('writes one wake row for two waits on the same attempt', async () => {
    const rig = setup({ waking: true })
    const first = rig.wait()
    const second = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    rig.finishWake(ELastWake.Ok)
    rig.settle({ ok: true })
    expect(await first).toEqual({ state: EWakeWait.Ready })
    expect(await second).toEqual({ state: EWakeWait.Ready })
    expect(rig.appended.map((draft) => draft.type)).toEqual([
      'sandbox-wake-started',
      'sandbox-wake-ended',
    ])
  })

  it('names Agent37 as the failing side, with the message Agent37 gave', async () => {
    const end = await failedEndOf({
      ok: false,
      reason: 'agent37 never answered',
      wakeFailure: {
        failure: ESandboxWakeFailure.Provider,
        sandboxReason: 'The operation timed out before the instance was ready',
      },
    })
    expect(end).toMatchObject({
      failure: ESandboxWakeFailure.Provider,
      sandboxReason: 'The operation timed out before the instance was ready',
    })
  })

  it('names the wake deadline', async () => {
    const end = await failedEndOf({
      ok: false,
      reason: 'the sandbox did not finish waking within 5 minutes',
      wakeFailure: { failure: ESandboxWakeFailure.Deadline },
    })
    expect(end).toMatchObject({ failure: ESandboxWakeFailure.Deadline })
    expect('sandboxReason' in end).toBe(false)
  })

  it('falls back to a plain error for a failure that names no side', async () => {
    const end = await failedEndOf({ ok: false, reason: 'the clone failed' })
    expect(end).toMatchObject({ failure: ESandboxWakeFailure.Error })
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
