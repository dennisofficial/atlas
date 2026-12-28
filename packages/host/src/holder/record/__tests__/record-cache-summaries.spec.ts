import { describe, expect, it } from 'bun:test'
import {
  ECompactionAnchor,
  EShellStatus,
  toCallId,
  visibleEvents,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { RecordCache } from '../record-cache'
import { THREAD, answered, appendTo, openThread, said } from './resume-fixtures'

const summarised = (fromSeq: number, throughSeq: number): RecordEventBody => ({
  type: 'history-summarised',
  fromSeq,
  throughSeq,
  anchor: ECompactionAnchor.Prefix,
  summary: 'earlier work',
})

const BODIES: RecordEventBody[] = [
  said('first'),
  answered('first reply'),
  {
    type: 'tool-called',
    callId: toCallId('call-1'),
    name: 'read',
    ordinal: 0,
  },
  {
    type: 'tool-result',
    callId: toCallId('call-1'),
    name: 'read',
    output: 'file body',
  },
  {
    type: 'background-shell-started',
    shellId: 'shell-1',
    command: 'bun dev',
  },
  said('second'),
  answered('second reply'),
  summarised(1, 6),
  {
    type: 'background-shell-ended',
    shellId: 'shell-1',
    command: 'bun dev',
    status: EShellStatus.Exited,
    output: '',
    droppedCharacters: 0,
    remainingCharacters: 0,
  },
  said('third'),
]

const seqsOf = (events: readonly { seq: number }[]): number[] => events.map((event) => event.seq)

describe('the records the agent reads after a summary', () => {
  const seed = async (bodies: readonly RecordEventBody[]) => {
    const { plane, epoch } = await openThread()
    const { events } = await appendTo({ plane, epoch, bodies })
    const cache = await RecordCache.load({ plane, threadId: THREAD })
    return { plane, epoch, events, cache }
  }

  it('never loads a summarized row and reads only the agent rows in its records', async () => {
    const { events, cache } = await seed(BODIES)

    expect(seqsOf(cache.windowEvents()).filter((seq) => seq >= 2 && seq <= 5)).toEqual([])
    expect(seqsOf(cache.visibleRecords())).toEqual(seqsOf(visibleEvents(events)))
    expect(seqsOf(cache.visibleRecords())).toEqual([7, 8, 9, 10])
  })

  it('keeps rewind semantics in its records when a rewind drops the summary', async () => {
    const { events, cache } = await seed([
      ...BODIES.slice(0, 8),
      { type: 'history-rewound', toSeq: 2 },
      said('after the rewind'),
    ])

    expect(seqsOf(cache.visibleRecords())).toEqual(seqsOf(visibleEvents(events)))
    expect(seqsOf(cache.visibleRecords())).toEqual([1, 2, 10])
  })

  it('reads the same loop events it read before the transcript separated', async () => {
    const { events, cache } = await seed(BODIES)

    expect(cache.visibleLoopEvents().map((event) => [event.seq, event.type])).toEqual([
      [7, 'assistant-said'],
      [8, 'history-compacted'],
      [9, 'background-shell-ended'],
      [10, 'user-said'],
    ])
    expect(visibleEvents(events).map((event) => event.seq)).toEqual([7, 8, 9, 10])
  })
})
