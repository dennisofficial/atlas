import { toEventId, toRunId, toThreadId, type Event } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { durableEntries } from '../durable-entries'
import { EEntryKind, type SystemNoticeEntry } from '../transcript-model'

let seq = 0

const envelope = () => {
  seq += 1
  return {
    id: toEventId(`e${seq}`),
    seq,
    threadId: toThreadId('t'),
    runId: toRunId('r'),
    depth: 0,
    at: '2026-12-02T00:00:00.000Z',
  }
}

const nudge = (args: { text: string; label?: string | undefined }): Event => ({
  ...envelope(),
  type: 'nudge',
  text: args.text,
  lifetimeSteps: 1_000_000,
  ...(args.label === undefined ? {} : { label: args.label }),
})

const notices = (events: readonly Event[]): SystemNoticeEntry[] =>
  durableEntries({ events }).filter(
    (entry): entry is SystemNoticeEntry => entry.kind === EEntryKind.SystemNotice,
  )

describe('a nudge row', () => {
  it('names the row with the label the nudge carries', () => {
    expect(notices([nudge({ text: 'keep working', label: 'goal continued' })])).toMatchObject([
      {
        kind: EEntryKind.SystemNotice,
        author: 'model',
        text: 'goal continued',
        content: 'keep working',
      },
    ])
  })

  it('falls back to the word nudge when the nudge carries no label', () => {
    expect(notices([nudge({ text: 'keep working' })])).toMatchObject([{ text: 'nudge' }])
  })
})
