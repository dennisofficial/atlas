import { describe, expect, it } from 'bun:test'
import {
  EPodPowerPhase,
  ESandboxWakeFailure,
  ESandboxWakeStage,
  ESandboxWakeState,
} from '@dltech/atlas-core'
import { sandboxWakeEntryOf, wakeRowViewOf } from '@dltech/atlas-client/transcript'
import { ESandboxStatus } from '@dltech/atlas-protocol'

import { podStateTextOf } from '../pod-presentation'
import { podSectionViewOf } from '../pod-section-view'
import { EPodState } from '../pod-state'

const AGENT37_REASON =
  'The operation timed out before the instance was ready. Try again, and contact support if it persists.'

const pod = { phase: 'steady' as const, power: { phase: EPodPowerPhase.Failed } }
const sandbox = {
  status: ESandboxStatus.Waking,
  at: '2026-12-04T14:48:50.000Z',
  reason: AGENT37_REASON,
}

const entry = sandboxWakeEntryOf({
  key: 'evt_wake',
  wake: {
    wakeId: 'wake-1',
    provider: 'agent37',
    instanceId: 'cgzg546qxw',
    sleptForMs: undefined,
    startedAt: '2026-12-04T14:48:47.901Z',
    startedSeq: 3145,
    state: ESandboxWakeState.Waking,
    stage: ESandboxWakeStage.Wake,
    durationMs: undefined,
    reason: undefined,
    report: undefined,
    failure: undefined,
    sandboxReason: undefined,
  },
})

describe('the transcript row and the pod section on a failed start', () => {
  const section = podSectionViewOf({ pod, live: true, sandbox })

  it('shows the same title the panel shows', () => {
    const title = podStateTextOf({
      state: section.state,
      starting: false,
      stopping: false,
      resizing: false,
      waiting: false,
    })
    const row = wakeRowViewOf({
      entry,
      latest: true,
      pod: { phase: EPodPowerPhase.Failed, sandboxReason: AGENT37_REASON },
      now: Date.parse(entry.startedAt) + 3_000,
    })
    expect(section.state).toBe(EPodState.Failed)
    expect(row.title).toBe(title)
  })

  it('shows the same body the panel shows', () => {
    const row = wakeRowViewOf({
      entry,
      latest: true,
      pod: { phase: EPodPowerPhase.Failed, sandboxReason: AGENT37_REASON },
      now: Date.parse(entry.startedAt) + 3_000,
    })
    expect(section.powerFailure).toBeDefined()
    expect(row.body).toBe(section.powerFailure ?? '')
  })

  it('keeps the deadline row out of the panel copy once the record carries it', () => {
    const row = wakeRowViewOf({
      entry: {
        ...entry,
        state: ESandboxWakeState.Failed,
        failure: ESandboxWakeFailure.Deadline,
        durationMs: 300_005,
      },
      latest: true,
      pod: { phase: EPodPowerPhase.Failed, sandboxReason: AGENT37_REASON },
      now: Date.parse(entry.startedAt) + 600_000,
    })
    expect(row.title).not.toBe(section.powerFailure)
    expect(row.body).not.toContain(AGENT37_REASON)
  })
})

describe('podSectionViewOf start hint', () => {
  it('carries the hint the caller computed', () => {
    const view = podSectionViewOf({ pod: undefined, live: false, startHint: 'still starting' })
    expect(view.startHint).toBe('still starting')
    expect(podSectionViewOf({ pod: undefined, live: false }).startHint).toBeUndefined()
  })
})
