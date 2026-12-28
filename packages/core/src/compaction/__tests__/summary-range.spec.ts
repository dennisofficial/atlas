import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '../../agents/status'
import { ECompactionAnchor } from '../../events/body'
import { toThreadId } from '../../events/ids'
import { chainBodies } from '../../record/checkpoint/__tests__/log-corpus'
import type { RecordEventBody } from '../../record/event'
import { visibleEvents } from '../../record/visibility'
import { visibleLoopEvents } from '../../record/loop-events'
import { splitWindowOf } from '../split-window'
import { currentRequestLines, splitRangeOf } from '../summary-range'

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

  it('never splits a tool call from its result', () => {
    const bodies = [
      said('first request'),
      { type: 'tool-called' as const, name: 'read', callId: 'call-1', input: { path: 'a.ts' } },
      reply('working on it'),
      { type: 'tool-result' as const, name: 'read', callId: 'call-1', output: 'export {}' },
      said('second request'),
    ] as RecordEventBody[]

    expect(rangeOf(bodies, 5)).toEqual({ fromSeq: 1, throughSeq: 4 })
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
})

describe('currentRequestLines', () => {
  it('adds the reply before the operator message, then the operator message', () => {
    const events = loopEventsOf([
      said('first request'),
      reply('the first answer'),
      said('the current request'),
      reply('the current answer'),
      reply('more work'),
    ])

    expect(currentRequestLines({ events, throughSeq: 3 })).toEqual([
      'Atlas: the first answer',
      'Operator: the current request',
    ])
  })

  it('carries the reply the operator answers, not the reply after it', () => {
    const events = loopEventsOf([
      said('which two changes?'),
      reply('1. Add the toggle\n2. Ship it'),
      said('1. Yes\n2. Do it'),
      reply('done'),
    ])

    expect(currentRequestLines({ events, throughSeq: 3 })).toEqual([
      'Atlas: 1. Add the toggle\n2. Ship it',
      'Operator: 1. Yes\n2. Do it',
    ])
  })

  it('stays out of the way when the kept part holds an operator message', () => {
    const events = loopEventsOf([said('the request'), reply('the answer'), said('kept')])

    expect(currentRequestLines({ events, throughSeq: 2 })).toEqual([])
  })

  it('returns nothing for a thread without an operator message', () => {
    const events = loopEventsOf([reply('the answer')])

    expect(currentRequestLines({ events, throughSeq: 0 })).toEqual([])
  })
})
