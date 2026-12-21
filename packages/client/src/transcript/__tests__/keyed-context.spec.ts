import { toCallId, toEventId, toRunId, toThreadId, type Event } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { durableEntries } from '../durable-entries'
import { toolRuns } from '@dltech/atlas-tool-view'
import { EEntryKind, type SystemContextEntry } from '../transcript-model'

let seq = 0

const envelope = () => {
  seq += 1
  return {
    id: toEventId(`q${seq}`),
    seq,
    threadId: toThreadId('t'),
    runId: toRunId('r'),
    depth: 0,
    at: '2026-11-23T00:00:00.000Z',
  }
}

const called = (n: number): Event =>
  ({
    ...envelope(),
    type: 'tool-called',
    callId: toCallId(`call-${n}`),
    name: 'write',
    input: {},
    ordinal: n,
  }) as Event

const resulted = (n: number): Event =>
  ({
    ...envelope(),
    type: 'tool-result',
    callId: toCallId(`call-${n}`),
    name: 'write',
    output: {},
  }) as Event

const loaded = (args: { slot: string; key: string; content: string }): Event =>
  ({ ...envelope(), type: 'context-loaded', ...args }) as Event

const legacyReview = (): Event => ({ ...envelope(), type: 'code-quality-reviewed' })

describe('a context event keyed to the call it followed', () => {
  const events = [
    called(1),
    resulted(1),
    loaded({ slot: 'review', key: 'call-1', content: 'finding A' }),
  ]

  it('becomes one attachment of that call', () => {
    const runs = toolRuns(events)

    expect(runs[0]?.calls[0]?.attachments).toEqual([
      { id: 'q3', slot: 'review', name: 'call-1', content: 'finding A' },
    ])
  })

  it('takes no system-context row of its own', () => {
    const contexts = durableEntries({ events }).filter(
      (entry): entry is SystemContextEntry => entry.kind === EEntryKind.SystemContext,
    )

    expect(contexts).toEqual([])
  })
})

describe('a stored code-quality-reviewed event', () => {
  it('leaves the tool run and the transcript as they were without it', () => {
    const plain = [called(1), resulted(1)]
    const withReview = [...plain, legacyReview()]

    expect(toolRuns(withReview)).toEqual(toolRuns(plain))
    expect(durableEntries({ events: withReview })).toEqual(durableEntries({ events: plain }))
  })
})
