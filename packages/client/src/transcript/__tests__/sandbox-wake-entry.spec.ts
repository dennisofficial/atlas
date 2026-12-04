import { describe, expect, it } from 'bun:test'
import { ESandboxWakeStage, ESandboxWakeState, type SandboxWake } from '@dltech/atlas-core'

import {
  sandboxWakeEntryOf,
  wakeDurationOf,
  wakeElapsedLabelOf,
  wakeEntryLabelOf,
  wakeLabelOf,
  wakingLabelOf,
} from '../sandbox-wake-entry'
import { EEntryKind } from '../transcript-model'

const wake = (overrides: Partial<SandboxWake>): SandboxWake => ({
  wakeId: 'wake-1',
  provider: 'agent37',
  instanceId: 'pod-1',
  startedAt: '2026-11-30T10:00:00.000Z',
  startedSeq: 3,
  state: ESandboxWakeState.Waking,
  stage: ESandboxWakeStage.Wake,
  durationMs: undefined,
  reason: undefined,
  report: undefined,
  failure: undefined,
  sandboxReason: undefined,
  sleptForMs: undefined,
  ...overrides,
})

describe('wakeDurationOf', () => {
  it('keeps one decimal under ten seconds', () => {
    expect(wakeDurationOf(800)).toBe('0.8 s')
    expect(wakeDurationOf(9_940)).toBe('9.9 s')
  })

  it('rounds to whole seconds from ten seconds up to two minutes', () => {
    expect(wakeDurationOf(10_000)).toBe('10 s')
    expect(wakeDurationOf(89_400)).toBe('89 s')
    expect(wakeDurationOf(120_000)).toBe('120 s')
  })

  it('reads minutes and seconds past two minutes', () => {
    expect(wakeDurationOf(125_000)).toBe('2 min 5 s')
    expect(wakeDurationOf(300_000)).toBe('5 min 0 s')
  })
})

describe('wakeElapsedLabelOf', () => {
  const startedAt = '2026-11-30T10:00:00.000Z'
  const atSeconds = (seconds: number): number => Date.parse(startedAt) + seconds * 1000

  it('reads no number until a whole second has passed', () => {
    expect(wakeElapsedLabelOf({ startedAt, now: Date.parse(startedAt) })).toBe('')
    expect(wakeElapsedLabelOf({ startedAt, now: atSeconds(0.9) })).toBe('')
    expect(wakeElapsedLabelOf({ startedAt, now: atSeconds(1) })).toBe('1 s')
  })

  it('counts whole seconds without a decimal', () => {
    expect(wakeElapsedLabelOf({ startedAt, now: atSeconds(12.7) })).toBe('12 s')
    expect(wakeElapsedLabelOf({ startedAt, now: atSeconds(120) })).toBe('120 s')
  })

  it('reads minutes and seconds past two minutes', () => {
    expect(wakeElapsedLabelOf({ startedAt, now: atSeconds(125) })).toBe('2 min 5 s')
  })

  it('clamps a clock that started behind the wake to no elapsed time', () => {
    expect(wakeElapsedLabelOf({ startedAt, now: atSeconds(-30) })).toBe('')
  })

  it('reads no number for a start it cannot parse', () => {
    expect(wakeElapsedLabelOf({ startedAt: 'not a time', now: Date.now() })).toBe('')
  })
})

describe('wakingLabelOf', () => {
  const startedAt = '2026-11-30T10:00:00.000Z'

  it('counts the wake from the start the record carries', () => {
    expect(wakingLabelOf({ startedAt, now: Date.parse(startedAt) + 12_000 })).toBe(
      'Waking sandbox… 12 s',
    )
  })

  it('says only that the sandbox is waking in the first second', () => {
    expect(wakingLabelOf({ startedAt, now: Date.parse(startedAt) })).toBe('Waking sandbox…')
  })
})

describe('wakeEntryLabelOf', () => {
  const startedAt = '2026-11-30T10:00:00.000Z'
  const entry = { state: ESandboxWakeState.Waking, startedAt, text: 'Waking sandbox…' }

  it('counts a wake that is still running', () => {
    expect(wakeEntryLabelOf({ entry, now: Date.parse(startedAt) + 125_000 })).toBe(
      'Waking sandbox… 2 min 5 s',
    )
  })

  it('counts on the long-sleep label of a sandbox that slept for hours', () => {
    const slept = sandboxWakeEntryOf({
      key: 'k',
      wake: wake({ startedAt, sleptForMs: 7 * 3_600_000 + 26 * 60_000 }),
    })
    expect(wakeEntryLabelOf({ entry: slept, now: Date.parse(startedAt) + 12_000 })).toBe(
      'Waking sandbox after 7 h 26 min asleep, this can take a few minutes… 12 s',
    )
  })

  it('keeps the label a finished wake was recorded with', () => {
    const ready = { ...entry, state: ESandboxWakeState.Ready, text: 'Woke sandbox in 89 s' }
    expect(wakeEntryLabelOf({ entry: ready, now: Date.parse(startedAt) + 300_000 })).toBe(
      'Woke sandbox in 89 s',
    )
  })
})

describe('wakeLabelOf', () => {
  it('says what each wake state means', () => {
    expect(wakeLabelOf(wake({}))).toBe('Waking sandbox…')
    expect(wakeLabelOf(wake({ state: ESandboxWakeState.Ready, durationMs: 89_000 }))).toBe(
      'Woke sandbox in 89 s',
    )
    expect(wakeLabelOf(wake({ state: ESandboxWakeState.Failed, durationMs: 300_000 }))).toBe(
      'Sandbox wake failed',
    )
    expect(
      wakeLabelOf(
        wake({
          state: ESandboxWakeState.Failed,
          stage: ESandboxWakeStage.Setup,
          durationMs: 9_000,
        }),
      ),
    ).toBe('Sandbox setup failed')
    expect(wakeLabelOf(wake({ state: ESandboxWakeState.Interrupted }))).toBe(
      'Sandbox wake interrupted',
    )
  })

  it('says how long a sandbox that slept a long time slept, and keeps the short label otherwise', () => {
    const sevenHours = 7 * 3_600_000 + 26 * 60_000
    expect(wakeLabelOf(wake({ sleptForMs: sevenHours }))).toBe(
      'Waking sandbox after 7 h 26 min asleep, this can take a few minutes…',
    )
    expect(wakeLabelOf(wake({ sleptForMs: 5 * 3_600_000 }))).toBe('Waking sandbox…')
    expect(
      wakeLabelOf(
        wake({ state: ESandboxWakeState.Ready, durationMs: 89_000, sleptForMs: sevenHours }),
      ),
    ).toBe('Woke sandbox in 89 s')
  })
})

describe('sandboxWakeEntryOf', () => {
  it('carries the failure reason and report for the expandable body', () => {
    const entry = sandboxWakeEntryOf({
      key: 'e1',
      wake: wake({
        state: ESandboxWakeState.Failed,
        durationMs: 300_000,
        reason: 'wake timed out',
        report: 'session s1\nlast error: 502',
      }),
    })
    expect(entry).toMatchObject({
      kind: EEntryKind.SandboxWake,
      key: 'e1',
      text: 'Sandbox wake failed',
      state: ESandboxWakeState.Failed,
      reason: 'wake timed out',
      report: 'session s1\nlast error: 502',
    })
  })
})
