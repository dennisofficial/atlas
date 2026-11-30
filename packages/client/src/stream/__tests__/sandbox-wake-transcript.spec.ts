import { describe, expect, it } from 'bun:test'
import {
  ESandboxWakeOutcome,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { durableEntries } from '../../transcript/durable-entries'
import { EEntryKind, type SandboxWakeEntry } from '../../transcript/transcript-model'
import { transcriptEventsOf } from '../transcript-events'
import { mintEvents } from './support'

const turnStarted: RecordEventBody = { type: 'turn-started', turnId: 't1', cause: ETurnCause.Input }
const user: RecordEventBody = { type: 'user-said', text: 'go' }
const wakeStarted = (wakeId: string): RecordEventBody => ({
  type: 'sandbox-wake-started',
  wakeId,
  provider: 'agent37',
})
const wakeEnded = (args: {
  wakeId: string
  outcome: ESandboxWakeOutcome
  durationMs: number
  reason?: string
  report?: string
}): RecordEventBody => ({ type: 'sandbox-wake-ended', ...args })
const turnEnded: RecordEventBody = {
  type: 'turn-ended',
  turnId: 't1',
  outcome: ETurnOutcome.Completed,
  by: ETurnEndedBy.Agent,
}

const wakeRowsOf = (bodies: readonly RecordEventBody[]): SandboxWakeEntry[] =>
  durableEntries({ events: transcriptEventsOf(mintEvents({ bodies })) }).filter(
    (entry): entry is SandboxWakeEntry => entry.kind === EEntryKind.SandboxWake,
  )

describe('the wake row in the transcript', () => {
  it('shows a spinner row while the wake is open', () => {
    const [row] = wakeRowsOf([turnStarted, user, wakeStarted('w1')])
    expect(row).toMatchObject({ text: 'Waking sandbox…', state: 'waking' })
  })

  it('settles the same row to ready with the duration', () => {
    const rows = wakeRowsOf([
      turnStarted,
      user,
      wakeStarted('w1'),
      wakeEnded({ wakeId: 'w1', outcome: ESandboxWakeOutcome.Ready, durationMs: 89_000 }),
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ text: 'Woke sandbox in 89 s', state: 'ready' })
  })

  it('shows the failure with its reason and report', () => {
    const [row] = wakeRowsOf([
      turnStarted,
      user,
      wakeStarted('w1'),
      wakeEnded({
        wakeId: 'w1',
        outcome: ESandboxWakeOutcome.Failed,
        durationMs: 300_000,
        reason: 'timed out',
        report: 'the report',
      }),
    ])
    expect(row).toMatchObject({
      text: 'Sandbox wake failed',
      state: 'failed',
      reason: 'timed out',
      report: 'the report',
    })
  })

  it('shows a wake the turn left open as interrupted', () => {
    const [row] = wakeRowsOf([turnStarted, user, wakeStarted('w1'), turnEnded])
    expect(row).toMatchObject({ text: 'Sandbox wake interrupted', state: 'interrupted' })
  })

  it('keeps no row for an ending without its start in the window', () => {
    expect(
      wakeRowsOf([
        wakeEnded({ wakeId: 'w0', outcome: ESandboxWakeOutcome.Ready, durationMs: 1_000 }),
      ]),
    ).toEqual([])
  })
})
