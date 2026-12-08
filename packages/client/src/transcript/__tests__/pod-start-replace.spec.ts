import { describe, expect, it } from 'bun:test'
import {
  EPodPowerPhase,
  ESandboxWakeFailure,
  ESandboxWakeStage,
  ESandboxWakeState,
} from '@dltech/atlas-core'

import { POD_START_SLOW_AFTER_MS, wakeRowViewOf } from '../pod-start-view'
import type { SandboxWakeEntry } from '../transcript-model'
import { EAuthor, EEntryKind } from '../transcript-model'

const STARTED_AT = '2026-12-04T14:48:47.901Z'
const START_MS = Date.parse(STARTED_AT)

const entry = (overrides: Partial<SandboxWakeEntry> = {}): SandboxWakeEntry => ({
  kind: EEntryKind.SandboxWake,
  author: EAuthor.Model,
  key: 'evt_wake',
  text: 'Waking sandbox…',
  state: ESandboxWakeState.Waking,
  provider: 'agent37',
  startedAt: STARTED_AT,
  stage: ESandboxWakeStage.Wake,
  sleptForMs: undefined,
  durationMs: undefined,
  reason: undefined,
  report: undefined,
  failure: undefined,
  sandboxReason: undefined,
  ...overrides,
})

const podIn = (phase: EPodPowerPhase | undefined) => ({
  phase,
  sandboxReason: undefined,
  agent37Status: undefined,
})

describe('Replace pod on the wake row', () => {
  it('opens on the latest waking row once the wake has run two minutes', () => {
    const at = (args: { elapsedMs: number; latest: boolean }) =>
      wakeRowViewOf({
        entry: entry(),
        latest: args.latest,
        pod: podIn(EPodPowerPhase.Starting),
        now: START_MS + args.elapsedMs,
      }).replacePod
    expect(at({ elapsedMs: 0, latest: true })).toBe(false)
    expect(at({ elapsedMs: POD_START_SLOW_AFTER_MS - 1, latest: true })).toBe(false)
    expect(at({ elapsedMs: POD_START_SLOW_AFTER_MS, latest: true })).toBe(true)
    expect(at({ elapsedMs: 30 * 60_000, latest: true })).toBe(true)
    expect(at({ elapsedMs: 30 * 60_000, latest: false })).toBe(false)
  })

  it('sits beside Retry when Agent37 reports the pod failed', () => {
    const row = wakeRowViewOf({
      entry: entry(),
      latest: true,
      pod: podIn(EPodPowerPhase.Failed),
      now: START_MS,
    })
    expect(row.replacePod).toBe(true)
  })

  it('sits beside Retry on the latest failed row only', () => {
    const failed = entry({ state: ESandboxWakeState.Failed, failure: ESandboxWakeFailure.Provider })
    const of = (latest: boolean) =>
      wakeRowViewOf({ entry: failed, latest, pod: podIn(EPodPowerPhase.Asleep), now: START_MS })
        .replacePod
    expect(of(true)).toBe(true)
    expect(of(false)).toBe(false)
  })
})
