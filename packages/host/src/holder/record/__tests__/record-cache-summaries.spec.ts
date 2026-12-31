import { describe, expect, it } from 'bun:test'
import {
  EAgentStart,
  EAgentStatus,
  ECompactionAnchor,
  EServiceStatus,
  EShellStatus,
  openShellCountOfState,
  toCallId,
  toThreadId,
  turnNotifyFactsOfState,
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

  it('loads only the shell start of the summarized rows and keeps it out of its records', async () => {
    const { events, cache } = await seed(BODIES)

    expect(seqsOf(cache.windowEvents()).filter((seq) => seq >= 2 && seq <= 5)).toEqual([5])
    expect(seqsOf(cache.visibleRecords())).toEqual(seqsOf(visibleEvents(events)))
    expect(seqsOf(cache.visibleRecords())).toEqual([7, 8, 9, 10])
  })

  it('still counts a running shell whose start was summarized', async () => {
    const { cache } = await seed(BODIES.slice(0, 8))

    expect(openShellCountOfState(cache.hostState())).toBe(1)
    expect((await cache.fullEvents()).map((event) => event.type)).toContain(
      'background-shell-started',
    )
  })

  it('does not count a shell or a service that also ended before the summary', async () => {
    const { cache } = await seed([
      said('first'),
      { type: 'background-shell-started', shellId: 'shell-1', command: 'bun dev' },
      { type: 'service-started', serviceId: 'svc-1', command: 'bun dev', pid: 1 },
      {
        type: 'background-shell-ended',
        shellId: 'shell-1',
        command: 'bun dev',
        status: EShellStatus.Exited,
        output: '',
        droppedCharacters: 0,
        remainingCharacters: 0,
      },
      {
        type: 'service-ended',
        serviceId: 'svc-1',
        command: 'bun dev',
        status: EServiceStatus.Exited,
        tail: '',
      },
      answered('first reply'),
      said('second'),
      summarised(1, 6),
    ])

    expect(openShellCountOfState(cache.hostState())).toBe(0)
    expect(
      (await cache.fullEvents())
        .map((event) => event.type)
        .filter((type) => type.startsWith('service-') || type.startsWith('background-shell-')),
    ).toEqual([
      'background-shell-started',
      'service-started',
      'background-shell-ended',
      'service-ended',
    ])
  })

  it('does not count a sub-agent that ended before the summary as pending work', async () => {
    const agent = { agentId: toThreadId('child-1'), agentType: 'explore', intent: 'look' }
    const { cache } = await seed([
      said('first'),
      { type: 'agent-spawned', ...agent, mode: EAgentStart.Fresh },
      {
        type: 'agent-ended',
        ...agent,
        status: EAgentStatus.Finished,
        prose: 'done',
        turns: 1,
        toolCalls: 1,
      },
      answered('first reply'),
      said('second'),
      summarised(1, 4),
    ])

    expect(turnNotifyFactsOfState(cache.hostState()).pending).toEqual([])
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
