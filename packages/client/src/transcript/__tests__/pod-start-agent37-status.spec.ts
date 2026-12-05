import { describe, expect, it } from 'bun:test'
import { EPodPowerPhase, ESandboxWakeStage, ESandboxWakeState } from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'

import { EWakeRowTone, podStartHintOf, wakeRowViewOf } from '../pod-start-view'
import { EAuthor, EEntryKind } from '../transcript-model'

const STARTED_AT = '2026-12-05T09:00:00.000Z'
const START_MS = Date.parse(STARTED_AT)
const TWENTY_SEVEN_MIN_MS = 27 * 60_000
const HOST_TIMEOUT_REASON = 'host operation timed out after 1599704ms'

const wakingPod = {
  phase: EPodPowerPhase.Starting,
  sandboxReason: HOST_TIMEOUT_REASON,
  agent37Status: ESandboxStatus.Waking,
}

describe('a wake Agent37 still reports as waking', () => {
  it('stays waking after 27 min with a provider reason, and shows status, wait and reason', () => {
    const row = wakeRowViewOf({
      entry: {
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
      },
      latest: true,
      pod: wakingPod,
      now: START_MS + TWENTY_SEVEN_MIN_MS,
    })
    expect(row.state).toBe(ESandboxWakeState.Waking)
    expect(row.working).toBe(true)
    expect(row.tone).not.toBe(EWakeRowTone.Failed)
    expect(row.body).toContain('waking')
    expect(row.body).toContain('27 min')
    expect(row.body).toContain('taking longer than usual')
    expect(row.body).toContain(HOST_TIMEOUT_REASON)
    expect(row.body).toBe(
      `Agent37 reports the pod waking for 27 min 0 s. This is taking longer than usual. Agent37 note: ${HOST_TIMEOUT_REASON}`,
    )
    expect(
      podStartHintOf({
        pod: wakingPod,
        openWake: { startedAt: STARTED_AT },
        now: START_MS + TWENTY_SEVEN_MIN_MS,
      }),
    ).toBe(row.body)
  })
})
