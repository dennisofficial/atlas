import { describe, expect, test } from 'bun:test'

import {
  DEFAULT_COMPACTION,
  ECompactionAnchor,
  compactionDue,
  transcriptOfRange,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  type Event,
} from '@dltech/atlas-core'

const threadId = toThreadId('thd_plan')
const at = '2026-01-01T00:00:00.000Z'

const envelope = (seq: number) => ({
  id: toEventId(`evt_${seq}`),
  seq,
  threadId,
  runId: toRunId('run_1'),
  depth: 0,
  at,
})

const said = (seq: number, text: string): Event => ({ ...envelope(seq), type: 'user-said', text })

const replied = (seq: number, text: string): Event => ({
  ...envelope(seq),
  type: 'assistant-said',
  parts: [{ type: 'text', text }],
})

const called = (seq: number, callId: string): Event => ({
  ...envelope(seq),
  type: 'tool-called',
  callId: toCallId(callId),
  name: 'read',
  input: {},
  ordinal: 0,
})

const settled = (seq: number, callId: string): Event => ({
  ...envelope(seq),
  type: 'tool-result',
  callId: toCallId(callId),
  name: 'read',
  output: 'ok',
})

const compacted = (seq: number, fromSeq: number, throughSeq: number): Event => ({
  ...envelope(seq),
  type: 'history-compacted',
  anchor: ECompactionAnchor.Prefix,
  fromSeq,
  throughSeq,
  summary: 'the old summary',
  replaced: throughSeq - fromSeq + 1,
})

const thread = (): readonly Event[] => [
  said(1, 'first request'),
  replied(2, 'x'.repeat(400)),
  said(3, 'second request'),
  replied(4, 'y'.repeat(400)),
  said(5, 'third request'),
]

const keptChars = (events: readonly Event[], throughSeq: number): number =>
  transcriptOfRange({
    events,
    fromSeq: throughSeq + 1,
    throughSeq: events.at(-1)?.seq ?? throughSeq,
    payloadLimit: DEFAULT_COMPACTION.toolResultChars,
  }).length

describe('default compaction', () => {
  test('nothing happens below the threshold', () => {
    expect(compactionDue({ events: thread(), projected: 500, window: 1_000 })).toBeUndefined()
  })

  test('nothing happens when the window is unknown', () => {
    expect(compactionDue({ events: thread(), projected: 5_000, window: 0 })).toBeUndefined()
  })

  test('nothing happens on an empty thread', () => {
    expect(compactionDue({ events: [], projected: 900, window: 1_000 })).toBeUndefined()
  })

  test('it compacts at the threshold', () => {
    const due = compactionDue({ events: thread(), projected: 900, window: 1_000 })
    expect(due).toBeDefined()
    expect(due?.fromSeq).toBe(1)
    expect(due?.replaced).toBe(
      thread().filter((event) => event.seq <= (due?.throughSeq ?? 0)).length,
    )
  })

  test('it keeps the recent turns inside their token budget', () => {
    const events = [
      said(1, 'a'),
      replied(2, 'b'.repeat(4_000)),
      said(3, 'c'),
      replied(4, 'd'.repeat(4_000)),
      said(5, 'e'),
    ]
    const due = compactionDue({ events, projected: 950, window: 1_000 })
    expect(due).toBeDefined()
    expect(keptChars(events, due?.throughSeq ?? 0)).toBeLessThanOrEqual(2_000)
  })

  test('it tunes through the settings', () => {
    const settings = { ...DEFAULT_COMPACTION, threshold: 0.5 }
    expect(
      compactionDue({ events: thread(), projected: 600, window: 1_000, settings }),
    ).toBeDefined()
    expect(compactionDue({ events: thread(), projected: 600, window: 1_000 })).toBeUndefined()
  })

  test('it never cuts through a tool call', () => {
    const events = [said(1, 'a'), called(2, 'c1'), settled(3, 'c1'), said(4, 'b')]
    const due = compactionDue({ events, projected: 950, window: 1_000 })
    expect(due?.throughSeq).toBeDefined()
    expect(due?.throughSeq).not.toBe(2)
  })

  test('it measures the prose it keeps in full, not clipped to the tool-result limit', () => {
    const events = [said(1, 'a'), replied(2, 'b'.repeat(4_000)), said(3, 'c')]
    const due = compactionDue({ events, projected: 1_700, window: 1_700 })
    expect(due?.throughSeq).toBe(2)
  })

  test('a further compaction replaces the earlier range instead of stacking a second summary', () => {
    const events = [
      said(1, 'first request'),
      replied(2, 'x'.repeat(400)),
      compacted(3, 1, 2),
      said(4, 'second request'),
      replied(5, 'y'.repeat(400)),
      said(6, 'third request'),
    ]
    const due = compactionDue({ events, projected: 950, window: 1_000 })
    expect(due?.fromSeq).toBe(1)
    expect(due?.replaced).toBe((due?.throughSeq ?? 0) - 1 + 1)
  })
})
