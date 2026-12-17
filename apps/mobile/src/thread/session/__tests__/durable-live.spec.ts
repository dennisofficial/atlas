import { describe, expect, it } from 'bun:test'

import {
  ESessionConnection,
  type SessionSnapshot,
  transcriptEventsOf,
} from '@dltech/atlas-client/stream'
import {
  createTranscriptFold,
  deriveTranscript,
  overlayStepOf,
  type InFlightStep,
} from '@dltech/atlas-client/transcript'
import { EStreamBlockKind } from '@dltech/atlas-protocol'

import { eventSchema } from '../registered-plugins'
import { entryFolds, eventTypes } from '../registered-plugins'
import { durableThreadOf, threadModelOf } from '../rows'

const envelope = (seq: number) => ({
  id: `evt_${seq}`,
  seq,
  threadId: 'thr_1',
  runId: 'run_1',
  depth: 0,
  at: `2026-11-08T20:00:0${seq}.000Z`,
  epoch: 0,
  prevHash: '0'.repeat(64),
})

const snapshotOf = (
  raw: readonly unknown[],
  overlay: SessionSnapshot['overlay'],
): SessionSnapshot => ({
  events: raw.map((event) => eventSchema.parse(event)),
  foldable: raw.map((event) => eventSchema.parse(event)),
  quickStops: [],
  pending: { pending: [] },
  cursor: undefined,
  status: undefined,
  overlay,
  prompts: [],
  shells: {},
  toolOutputs: new Map(),
  connection: ESessionConnection.Live,
  error: undefined,
  skipped: 0,
  writerAhead: false,
  fromCache: false,
})

const said = { ...envelope(1), type: 'user-said', text: 'hello there' }

const answered = {
  ...envelope(2),
  type: 'assistant-said',
  parts: [{ type: 'text', text: 'on it' }],
}

const asked = {
  ...envelope(3),
  type: 'tool-called',
  callId: 'call_1',
  name: 'bash',
  input: { command: 'ls' },
  ordinal: 0,
}

const overlay: SessionSnapshot['overlay'] = {
  key: { runId: 'run_1', step: 1, attempt: 0 },
  afterSeq: 3,
  blocks: [{ block: 'b1', kind: EStreamBlockKind.Text, text: 'streaming words' }],
  ended: false,
}

const liveOf = (snapshot: SessionSnapshot): InFlightStep[] => overlayStepOf(snapshot.overlay)

describe('the durable and live halves', () => {
  it('assembles what the single-pass derive makes', () => {
    const snapshot = snapshotOf([said, answered, asked], overlay)
    const durable = durableThreadOf({ snapshot, fold: createTranscriptFold() })
    const model = threadModelOf({
      durable,
      overlay: snapshot.overlay,
      events: snapshot.events,
      toolOutputs: snapshot.toolOutputs,
    })

    const whole = deriveTranscript({
      events: transcriptEventsOf(snapshot.events, eventTypes),
      signals: [],
      steps: liveOf(snapshot),
      pluginEntries: entryFolds,
    })

    expect(model).toEqual({
      entries: whole.entries,
      streaming: whole.streaming,
      failure: whole.failure?.message ?? null,
    })
  })

  it('keeps the durable entries when only the overlay grows', () => {
    const snapshot = snapshotOf([said, answered, asked], overlay)
    const fold = createTranscriptFold()
    const before = durableThreadOf({ snapshot, fold })
    const grown: SessionSnapshot = {
      ...snapshot,
      overlay: { ...overlay, blocks: [{ block: 'b1', kind: EStreamBlockKind.Text, text: 'more' }] },
    }
    const after = durableThreadOf({ snapshot: grown, fold })

    expect(after.entries).toBe(before.entries)
  })
})
