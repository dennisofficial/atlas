import { describe, expect, it } from 'bun:test'

import { chainEvents } from '../chain-events'
import { recordEventSchema, type RecordEventBody } from '../event'
import { isRecordOnly, toLoopEvent } from '../loop-events'
import {
  ESandboxWakeOutcome,
  ESandboxWakeStage,
  ESandboxWakeState,
  openSandboxWakeOf,
  sandboxWakesOf,
  sleepAgeLabelOf,
} from '../sandbox-wake'
import { ETurnEndedBy, ETurnOutcome } from '../turns'
import { NOW, runId, threadId } from './support'

const log = (bodies: RecordEventBody[]) =>
  chainEvents({ threadId, runId, epoch: 1, at: NOW, bodies })

const started = (
  wakeId: string,
  extra: { sleptForMs?: number; wakeStartedAt?: string } = {},
): RecordEventBody => ({
  type: 'sandbox-wake-started',
  wakeId,
  provider: 'agent37',
  instanceId: '6dg87v4hva',
  ...(extra.sleptForMs === undefined ? {} : { sleptForMs: extra.sleptForMs }),
  ...(extra.wakeStartedAt === undefined ? {} : { wakeStartedAt: extra.wakeStartedAt }),
})

const ended = (wakeId: string, outcome: ESandboxWakeOutcome): RecordEventBody => ({
  type: 'sandbox-wake-ended',
  wakeId,
  outcome,
  durationMs: 89_000,
  ...(outcome === ESandboxWakeOutcome.Failed ? { reason: '409 try_again', report: 'r' } : {}),
})

describe('sandbox wake events', () => {
  it('round-trip through the event schema and stay out of the model view', () => {
    const events = log([started('w1'), ended('w1', ESandboxWakeOutcome.Ready)])
    for (const event of events) {
      expect(recordEventSchema.parse(event).type).toBe(event.type)
      expect(isRecordOnly(event as never)).toBe(true)
      expect(toLoopEvent({ event: event as never })).toBeUndefined()
    }
  })

  it('folds a started wake as open until it ends', () => {
    expect(openSandboxWakeOf(log([started('w1')]))?.wakeId).toBe('w1')
    const wakes = sandboxWakesOf(log([started('w1'), ended('w1', ESandboxWakeOutcome.Ready)]))
    expect(wakes).toHaveLength(1)
    expect(wakes[0]?.state).toBe(ESandboxWakeState.Ready)
    expect(wakes[0]?.durationMs).toBe(89_000)
  })

  it('carries how long the sandbox slept before the wake', () => {
    const wakes = sandboxWakesOf(log([started('w1', { sleptForMs: 26_780_000 })]))
    expect(wakes[0]?.sleptForMs).toBe(26_780_000)
    expect(sandboxWakesOf(log([started('w2')]))[0]?.sleptForMs).toBeUndefined()
  })

  it('starts the wake at the recorded wake start, before the record was written', () => {
    const wakeStartedAt = '2026-12-01T14:13:39.233Z'
    const [wake] = sandboxWakesOf(log([started('w1', { wakeStartedAt })]))
    expect(wake?.startedAt).toBe(wakeStartedAt)
    expect(sandboxWakesOf(log([started('w1')]))[0]?.startedAt).toBe(NOW)
  })

  it('keeps the failure reason and report', () => {
    const wakes = sandboxWakesOf(log([started('w1'), ended('w1', ESandboxWakeOutcome.Failed)]))
    expect(wakes[0]?.state).toBe(ESandboxWakeState.Failed)
    expect(wakes[0]?.reason).toBe('409 try_again')
    expect(wakes[0]?.report).toBe('r')
  })

  it('marks a wake interrupted when a later wake starts or the turn ends without an end', () => {
    const relaunched = sandboxWakesOf(log([started('w1'), started('w2')]))
    expect(relaunched.map((wake) => wake.state)).toEqual([
      ESandboxWakeState.Interrupted,
      ESandboxWakeState.Waking,
    ])
    const turnEnded = sandboxWakesOf(
      log([
        started('w1'),
        {
          type: 'turn-ended',
          turnId: 't1',
          outcome: ETurnOutcome.Interrupted,
          by: ETurnEndedBy.Host,
        },
      ]),
    )
    expect(turnEnded[0]?.state).toBe(ESandboxWakeState.Interrupted)
  })
})

describe('sandbox wake stage', () => {
  it('reads a wake end without a stage as a wake stage', () => {
    const [wake] = sandboxWakesOf(log([started('w1'), ended('w1', ESandboxWakeOutcome.Failed)]))
    expect(wake?.stage).toBe(ESandboxWakeStage.Wake)
  })

  it('carries the setup stage of a failed end', () => {
    const [wake] = sandboxWakesOf(
      log([
        started('w1'),
        {
          type: 'sandbox-wake-ended',
          wakeId: 'w1',
          outcome: ESandboxWakeOutcome.Failed,
          durationMs: 1_000,
          stage: ESandboxWakeStage.Setup,
        },
      ]),
    )
    expect(wake?.stage).toBe(ESandboxWakeStage.Setup)
  })
})

describe('sleepAgeLabelOf', () => {
  it('reads hours and minutes of sleep', () => {
    expect(sleepAgeLabelOf(26_780_000)).toBe('7 h 26 min')
    expect(sleepAgeLabelOf(7_200_000)).toBe('2 h')
    expect(sleepAgeLabelOf(45_000)).toBe('1 min')
  })
})
