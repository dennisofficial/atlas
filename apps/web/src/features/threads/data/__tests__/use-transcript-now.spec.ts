import { describe, expect, it } from 'bun:test'
import {
  EAgentStatus,
  ESandboxWakeOutcome,
  ETurnCause,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { transcriptEventsOf } from '@dltech/atlas-client/stream'
import { EShellTone } from '@dltech/atlas-client/transcript'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'

import { durableTranscriptOf, transcriptViewOf } from '../transcript-items'
import { transcriptClockTicks } from '../use-transcript-now'

const turnStarted: RecordEventBody = { type: 'turn-started', turnId: 't1', cause: ETurnCause.Input }
const user: RecordEventBody = { type: 'user-said', text: 'go' }
const wakeStarted: RecordEventBody = {
  type: 'sandbox-wake-started',
  wakeId: 'wake-1',
  provider: 'agent37',
  wakeStartedAt: '2026-12-04T14:48:47.901Z',
}
const wakeEnded: RecordEventBody = {
  type: 'sandbox-wake-ended',
  wakeId: 'wake-1',
  outcome: ESandboxWakeOutcome.Ready,
  durationMs: 4_000,
}

const itemsOf = (bodies: readonly RecordEventBody[]) =>
  transcriptViewOf({
    durable: durableTranscriptOf({ events: transcriptEventsOf(mintEvents({ bodies })) }),
    live: [],
  }).items

describe('the transcript clock', () => {
  it('ticks while the latest wake row is still open', () => {
    expect(
      transcriptClockTicks({ items: itemsOf([turnStarted, user, wakeStarted]), working: false }),
    ).toBe(true)
  })

  it('stops once the wake row closes', () => {
    expect(
      transcriptClockTicks({
        items: itemsOf([turnStarted, user, wakeStarted, wakeEnded]),
        working: false,
      }),
    ).toBe(false)
  })

  it('does not tick for a transcript with nothing live', () => {
    expect(transcriptClockTicks({ items: itemsOf([turnStarted, user]), working: false })).toBe(
      false,
    )
  })

  it('ticks while the turn is working, whatever the rows say', () => {
    expect(transcriptClockTicks({ items: [], working: true })).toBe(true)
  })

  it('ticks while a docked sub-agent still runs', () => {
    expect(
      transcriptClockTicks({
        items: [],
        working: false,
        spawns: [
          {
            id: 'evt_3',
            agentId: 'thr_child',
            agentType: 'explore',
            intent: 'vault audit',
            status: EAgentStatus.Running,
            at: '2026-12-04T14:48:47.901Z',
          },
        ],
      }),
    ).toBe(true)
  })

  it('ticks while a docked background shell still runs', () => {
    expect(
      transcriptClockTicks({
        items: [],
        working: false,
        shells: [
          {
            id: 'shell-1',
            command: 'bun run ci:local',
            tone: EShellTone.Running,
            at: '2026-12-04T14:48:47.901Z',
          },
        ],
      }),
    ).toBe(true)
  })

  it('stops once every docked shell has ended', () => {
    expect(
      transcriptClockTicks({
        items: [],
        working: false,
        shells: [
          {
            id: 'shell-1',
            command: 'bun run ci:local',
            tone: EShellTone.Done,
            at: '2026-12-04T14:48:47.901Z',
            endedAt: '2026-12-04T14:58:47.901Z',
          },
        ],
      }),
    ).toBe(false)
  })
})
