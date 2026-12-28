import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '../../agents/status'
import { ECompactionAnchor } from '../../events/body'
import { toCallId, toThreadId } from '../../events/ids'
import { chainBodies } from '../../record/checkpoint/__tests__/log-corpus'
import type { RecordEvent, RecordEventBody } from '../../record/event'
import {
  EMPTY_VISIBILITY,
  stepVisibility,
  visibleEvents,
  type VisibilityState,
} from '../../record/visibility'
import { visibleLoopEvents } from '../../record/loop-events'
import { splitWindowOf } from '../split-window'
import { eventWeightOf } from '../split-text'
import { splitRangeOf, survivingRequestLines } from '../summary-range'

const bodiesOf = (bodies: RecordEventBody[]) => chainBodies(bodies)

const loopEventsOf = (bodies: RecordEventBody[]) => visibleLoopEvents(bodiesOf(bodies))

const rangeOf = (bodies: RecordEventBody[], splitSeq: number) => {
  const window = splitWindowOf(visibleEvents(bodiesOf(bodies)))
  return splitRangeOf({ events: loopEventsOf(bodies), window, splitSeq })
}

const reply = (text: string): RecordEventBody => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text }],
})

const said = (text: string): RecordEventBody => ({ type: 'user-said', text })

describe('splitRangeOf', () => {
  it('ends the summarised range just before the agent reply the model keeps word for word', () => {
    const bodies = [
      said('first request'),
      reply('the first answer'),
      said('second request'),
      reply('the second answer'),
      said('third request'),
    ]

    expect(rangeOf(bodies, 5)).toEqual({ fromSeq: 1, throughSeq: 3 })
  })

  it('never splits a tool call from its result, and carries the reply it covers', () => {
    const bodies = [
      said('the request'),
      { type: 'tool-called' as const, name: 'read', callId: 'call-1', input: { path: 'a.ts' } },
      reply('working on it'),
      { type: 'tool-result' as const, name: 'read', callId: 'call-1', output: 'export {}' },
      said('second request'),
    ] as RecordEventBody[]

    expect(rangeOf(bodies, 5)).toEqual({ fromSeq: 1, throughSeq: 4, carryReplySeq: 3 })
    expect(splitCallsIn(bodies, 4)).toEqual([])
  })

  it('summarises up to the split when there is no reply before it', () => {
    const bodies = [said('first request'), reply('the answer'), said('second request')]

    expect(rangeOf(bodies, 3)).toEqual({ fromSeq: 1, throughSeq: 1 })
  })

  it('starts at the first event after the last summary', () => {
    const bodies = [
      reply('already summarised'),
      {
        type: 'history-summarised' as const,
        fromSeq: 1,
        throughSeq: 1,
        anchor: ECompactionAnchor.Prefix,
        summary: 'what happened',
      },
      said('after the summary'),
      reply('answer'),
      said('next request'),
    ] as RecordEventBody[]

    expect(rangeOf(bodies, 5)).toEqual({ fromSeq: 3, throughSeq: 3 })
  })

  it('summarises past an earlier summary, which stays in context', () => {
    const bodies = [
      said('the request'),
      reply('the first answer'),
      reply('kept tail one'),
      reply('kept tail two'),
      reply('kept tail three'),
      {
        type: 'history-summarised' as const,
        fromSeq: 1,
        throughSeq: 2,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the first summary',
      },
      reply('after the summary'),
      reply('more'),
      reply('more still'),
      reply('the last answer'),
    ] as RecordEventBody[]

    expect(rangeOf(bodies, 9)).toEqual({ fromSeq: 3, throughSeq: 7 })
  })

  it('moves the cut back until it no longer splits a tool call', () => {
    const bodies = [
      said('the request'),
      { type: 'tool-called' as const, name: 'read', callId: 'call-1', input: { path: 'a.ts' } },
      {
        type: 'agent-ended' as const,
        agentId: toThreadId('thread-child'),
        agentType: 'Explore',
        intent: 'look',
        status: EAgentStatus.Finished,
        prose: 'found it',
        turns: 1,
        toolCalls: 0,
        relayed: false,
      },
      { type: 'tool-result' as const, name: 'read', callId: 'call-1', output: 'export {}' },
    ] as RecordEventBody[]

    expect(rangeOf(bodies, 4)).toEqual({ fromSeq: 1, throughSeq: 1 })
  })

  it('keeps a tool call together when the range spans a summary', () => {
    const bodies = [
      said('the request'),
      { type: 'tool-called' as const, name: 'read', callId: 'call-1', input: { path: 'a.ts' } },
      {
        type: 'history-summarised' as const,
        fromSeq: 1,
        throughSeq: 1,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the first summary',
      },
      { type: 'tool-result' as const, name: 'read', callId: 'call-1', output: 'export {}' },
      said('the next request'),
    ] as RecordEventBody[]

    expect(rangeOf(bodies, 5)).toEqual({ fromSeq: 2, throughSeq: 4 })
  })

  it('cuts at the split when moving back to the last reply would lose most of the weight', () => {
    const bodies = probeBodies()

    const range = rangeOf(bodies, 78)

    expect(range).toEqual({ fromSeq: 1, throughSeq: 77, carryReplySeq: 43 })
    expect(shareOf(bodies, range?.throughSeq ?? 0, 78)).toBeGreaterThan(0.4)
    expect(shareOf(bodies, range?.throughSeq ?? 0, 78)).toBeLessThan(0.7)
    expect(splitCallsIn(bodies, range?.throughSeq ?? 0)).toEqual([])
  })
})

const stateOf = (events: readonly RecordEvent[]): VisibilityState =>
  events.reduce(stepVisibility, EMPTY_VISIBILITY)

const toolStep = (index: number, size: number): RecordEventBody[] => [
  {
    type: 'tool-called',
    name: 'bash',
    ordinal: 0,
    callId: toCallId(`call-${index}`),
    input: { command: `echo ${index}` },
  },
  {
    type: 'tool-result',
    name: 'bash',
    callId: toCallId(`call-${index}`),
    output: { text: 'x'.repeat(size) },
  },
]

const nudge = (): RecordEventBody => ({ type: 'nudge', text: '', lifetimeSteps: 1 })

const probeBodies = (): RecordEventBody[] => {
  const head = Array.from({ length: 20 }, (_held, index) => toolStep(index, 0)).flat()
  const tail = Array.from({ length: 30 }, (_held, index) => toolStep(index + 20, 3_000)).flat()
  return [
    ...head,
    ...toolStep(50, 0),
    reply('the last words'),
    nudge(),
    nudge(),
    nudge(),
    said('the operator request'),
    ...tail,
    nudge(),
  ]
}

const shareOf = (bodies: RecordEventBody[], throughSeq: number, splitSeq: number): number => {
  const events = loopEventsOf(bodies)
  const total = events.reduce((sum, event) => sum + eventWeightOf(event), 0)
  const covered = events
    .filter((event) => event.seq >= 1 && event.seq <= throughSeq && event.seq < splitSeq)
    .reduce((sum, event) => sum + eventWeightOf(event), 0)
  return total === 0 ? 0 : covered / total
}

const splitCallsIn = (bodies: RecordEventBody[], throughSeq: number): string[] => {
  const events = bodiesOf(bodies)
  const calls = events.flatMap((event) =>
    event.type === 'tool-called' ? [{ callId: event.callId, seq: event.seq }] : [],
  )
  const results = events.flatMap((event) =>
    event.type === 'tool-result' ? [{ callId: event.callId, seq: event.seq }] : [],
  )
  return calls.flatMap((call) => {
    const result = results.find((held) => held.callId === call.callId)
    if (result === undefined) return []
    const inside = call.seq <= throughSeq && result.seq <= throughSeq
    const outside = call.seq > throughSeq && result.seq > throughSeq
    return inside || outside ? [] : [call.callId]
  })
}

const carriedOf = (bodies: RecordEventBody[], throughSeq: number, carryReplySeq?: number) => {
  const events = bodiesOf(bodies)
  return survivingRequestLines({
    events,
    visibility: stateOf(events),
    throughSeq,
    ...(carryReplySeq === undefined ? {} : { carryReplySeq }),
  })
}

const reported = (prose: string): RecordEventBody => ({
  type: 'agent-reported',
  agentId: toThreadId('thread-sub'),
  agentType: 'teammate',
  intent: 'keep working',
  prose,
})

describe('survivingRequestLines', () => {
  it('carries the last reply of a thread that has no operator message', () => {
    const bodies = [reported('start'), reply('the plan so far'), ...toolStep(1, 10)]

    expect(carriedOf(bodies, 4, 2)).toEqual(['Atlas: the plan so far'])
    expect(carriedOf(bodies, 4)).toEqual([])
  })

  it('adds the reply before the operator message, then the operator message', () => {
    const bodies = [
      said('first request'),
      reply('the first answer'),
      said('the current request'),
      reply('the current answer'),
      reply('more work'),
    ]

    expect(carriedOf(bodies, 3)).toEqual([
      'Atlas: the first answer',
      'Operator: the current request',
    ])
  })

  it('carries the reply the operator answers, not the reply after it', () => {
    const bodies = [
      said('which two changes?'),
      reply('1. Add the toggle\n2. Ship it'),
      said('1. Yes\n2. Do it'),
      reply('done'),
    ]

    expect(carriedOf(bodies, 3)).toEqual([
      'Atlas: 1. Add the toggle\n2. Ship it',
      'Operator: 1. Yes\n2. Do it',
    ])
  })

  it('stays out of the way when the kept part holds an operator message', () => {
    expect(carriedOf([said('the request'), reply('the answer'), said('kept')], 2)).toEqual([])
  })

  it('carries the answered reply when the kept part holds the operator message', () => {
    expect(carriedOf([reply('the answer'), said('kept')], 1, 1)).toEqual(['Atlas: the answer'])
  })

  it('returns nothing for a thread without an operator message', () => {
    expect(carriedOf([reply('the answer')], 0)).toEqual([])
  })

  it('carries several operator messages sent together as one request', () => {
    const bodies = [
      reply('the answer'),
      said('first part'),
      said('second part'),
      reported('a first report'),
      reported('a second report'),
    ]

    expect(carriedOf(bodies, 4)).toEqual([
      'Atlas: the answer',
      'Operator: first part\nOperator: second part',
    ])
  })

  it('does not carry a message that a rewind removed inside the summarised range', () => {
    const bodies = [
      said('the request'),
      said('the rewound message'),
      { type: 'history-rewound' as const, toSeq: 1 },
      reported('first report'),
      reported('second report'),
      reported('third report'),
    ]

    expect(carriedOf(bodies, 5)).toEqual(['Operator: the request'])
  })

  it('carries the surviving request when a rewound message sits after the cut', () => {
    const bodies = [
      said('the request'),
      said('the rewound message'),
      { type: 'history-rewound' as const, toSeq: 1 },
      reported('first report'),
      reported('second report'),
    ]

    expect(carriedOf(bodies, 1)).toEqual(['Operator: the request'])
  })

  it('still carries a request that earlier summaries hid', () => {
    const bodies = [
      said('the request'),
      reply('the answer'),
      {
        type: 'history-summarised' as const,
        fromSeq: 1,
        throughSeq: 2,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the first summary',
        auto: true,
      },
      reported('first report'),
      reported('second report'),
      {
        type: 'history-summarised' as const,
        fromSeq: 1,
        throughSeq: 6,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the second summary',
        auto: true,
      },
      reported('third report'),
    ]

    expect(carriedOf(bodies, 7)).toEqual(['Operator: the request'])
  })

  it("carries the agent's last reply when the range covers it", () => {
    const bodies = [reply('the earlier answer'), said('the request'), reply('the latest'), nudge()]

    expect(carriedOf(bodies, 3, 3)).toEqual([
      'Atlas: the earlier answer',
      'Operator: the request',
      'Atlas: the latest',
    ])
  })

  it('does not carry the same reply twice', () => {
    const bodies = [reply('the answer'), said('the request'), nudge()]

    expect(carriedOf(bodies, 2, 1)).toEqual(['Atlas: the answer', 'Operator: the request'])
  })
})
