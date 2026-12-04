import { describe, expect, it } from 'bun:test'
import {
  ESandboxWakeFailure,
  ESandboxWakeOutcome,
  ESandboxWakeState,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { transcriptEventsOf } from '@dltech/atlas-client/stream'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'

import { durableTranscriptOf, ETranscriptKind, transcriptViewOf } from '../transcript-items'

const WAKE_STARTED_AT = '2026-12-04T14:48:47.901Z'

const turnStarted: RecordEventBody = { type: 'turn-started', turnId: 't1', cause: ETurnCause.Input }
const user: RecordEventBody = { type: 'user-said', text: 'go' }
const wakeStarted = (wakeId: string): RecordEventBody => ({
  type: 'sandbox-wake-started',
  wakeId,
  provider: 'agent37',
  instanceId: 'cgzg546qxw',
  wakeStartedAt: WAKE_STARTED_AT,
})
const wakeEnded: RecordEventBody = {
  type: 'sandbox-wake-ended',
  wakeId: 'wake-1',
  outcome: ESandboxWakeOutcome.Failed,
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

const wakeRowsOf = (bodies: readonly RecordEventBody[]) => {
  const events = transcriptEventsOf(mintEvents({ bodies }))
  return transcriptViewOf({ durable: durableTranscriptOf({ events }), live: [] }).items.filter(
    (item) => item.kind === ETranscriptKind.Notice && item.wake !== undefined,
  )
}

describe('the latest wake row of the transcript', () => {
  it('marks the open wake as latest and carries its live entry', () => {
    const [row] = wakeRowsOf([turnStarted, user, wakeStarted('wake-1')])
    expect(row).toMatchObject({
      wakeLatest: true,
      wake: { state: ESandboxWakeState.Waking, failure: undefined },
    })
  })

  it('keeps the row latest once the record settles it to failed', () => {
    const [row] = wakeRowsOf([turnStarted, user, wakeStarted('wake-1'), wakeEnded, turnEnded])
    expect(row).toMatchObject({
      wakeLatest: true,
      wake: { state: ESandboxWakeState.Failed, failure: ESandboxWakeFailure.Deadline },
    })
  })

  it('marks only the last of several wakes as latest', () => {
    const rows = wakeRowsOf([
      turnStarted,
      wakeStarted('wake-1'),
      turnEnded,
      turnStarted,
      wakeStarted('wake-2'),
    ])
    expect(rows.map((row) => row.wakeLatest === true)).toEqual([false, true])
  })
})
