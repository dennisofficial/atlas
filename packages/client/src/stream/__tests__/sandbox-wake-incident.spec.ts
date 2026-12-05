import { describe, expect, it } from 'bun:test'
import {
  EPodPowerPhase,
  ESandboxWakeFailure,
  ESandboxWakeOutcome,
  ESandboxWakeStage,
  ESandboxWakeState,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { deriveTranscript } from '../../transcript/derive-transcript'
import {
  POD_START_FAILED_TITLE,
  podStartFailedBodyOf,
  wakeRowViewOf,
} from '../../transcript/pod-start-view'
import { EEntryKind, type SandboxWakeEntry } from '../../transcript/transcript-model'
import { transcriptEventsOf } from '../transcript-events'
import { mintEvents } from './support'

const WAKE_STARTED_AT = '2026-12-04T14:48:47.901Z'
const AGENT37_REASON =
  'The operation timed out before the instance was ready. Try again, and contact support if it persists.'

const turnStarted: RecordEventBody = { type: 'turn-started', turnId: 't1', cause: ETurnCause.Input }
const user: RecordEventBody = { type: 'user-said', text: 'go' }
const wakeStarted: RecordEventBody = {
  type: 'sandbox-wake-started',
  wakeId: 'wake-1',
  provider: 'agent37',
  instanceId: 'cgzg546qxw',
  wakeStartedAt: WAKE_STARTED_AT,
}
const wakeEnded: RecordEventBody = {
  type: 'sandbox-wake-ended',
  wakeId: 'wake-1',
  outcome: ESandboxWakeOutcome.Failed,
  stage: ESandboxWakeStage.Wake,
  durationMs: 300_005,
  failure: ESandboxWakeFailure.Deadline,
  reason: 'the workspace failed to prepare: the sandbox did not come up',
}
const turnEnded: RecordEventBody = {
  type: 'turn-ended',
  turnId: 't1',
  outcome: ETurnOutcome.Completed,
  by: ETurnEndedBy.Agent,
}

const wakeRowsOf = (bodies: readonly RecordEventBody[]): SandboxWakeEntry[] =>
  deriveTranscript({
    events: transcriptEventsOf(mintEvents({ bodies })),
    signals: [],
  }).entries.filter((entry): entry is SandboxWakeEntry => entry.kind === EEntryKind.SandboxWake)

const startMs = Date.parse(WAKE_STARTED_AT)
const failedStatus = {
  phase: EPodPowerPhase.Failed,
  sandboxReason: AGENT37_REASON,
  agent37Status: undefined,
}

describe('the pod-start row of the 2026-12-04 incident', () => {
  it('shows what the panel shows while Agent37 reports the pod failed and the wake is open', () => {
    const [row] = wakeRowsOf([turnStarted, user, wakeStarted])
    expect(row?.state).toBe(ESandboxWakeState.Waking)
    const view = wakeRowViewOf({
      entry: row as SandboxWakeEntry,
      latest: true,
      pod: failedStatus,
      now: startMs + 3_000,
    })
    expect(view).toMatchObject({
      state: ESandboxWakeState.Failed,
      title: POD_START_FAILED_TITLE,
      body: podStartFailedBodyOf(AGENT37_REASON),
      working: false,
    })
  })

  it('settles the same row to the deadline copy once the record carries the failure', () => {
    const rows = wakeRowsOf([turnStarted, user, wakeStarted, wakeEnded, turnEnded])
    expect(rows).toHaveLength(1)
    const [row] = rows
    expect(row).toMatchObject({
      state: ESandboxWakeState.Failed,
      failure: ESandboxWakeFailure.Deadline,
      durationMs: 300_005,
    })
    const view = wakeRowViewOf({
      entry: row as SandboxWakeEntry,
      latest: true,
      pod: failedStatus,
      now: startMs + 600_000,
    })
    expect(view.state).toBe(ESandboxWakeState.Failed)
    expect(view.title).toBe('Atlas stopped waiting for the pod after 5 min 0 s')
    expect(view.working).toBe(false)
    expect(view.report).toBeUndefined()
  })

  it('never reads the model-facing blob as the body of the settled row', () => {
    const [row] = wakeRowsOf([turnStarted, user, wakeStarted, wakeEnded, turnEnded])
    const view = wakeRowViewOf({
      entry: row as SandboxWakeEntry,
      latest: true,
      pod: failedStatus,
      now: startMs + 600_000,
    })
    expect(view.body).not.toContain('the workspace failed to prepare')
  })
})
