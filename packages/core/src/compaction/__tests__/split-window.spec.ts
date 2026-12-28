import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '../../agents/status'
import { ECompactionAnchor, EMessageOrigin } from '../../events/body'
import { toCallId, toThreadId } from '../../events/ids'
import { chainBodies } from '../../record/checkpoint/__tests__/log-corpus'
import type { RecordEventBody } from '../../record/event'
import { visibleEvents } from '../../record/visibility'
import { ESplitKind, splitWindowOf } from '../split-window'
import { fallbackSplitOf } from '../split-choice'

const eventsOf = (bodies: RecordEventBody[]) => visibleEvents(chainBodies(bodies))

const reply = (size: number): RecordEventBody => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text: 'r'.repeat(size) }],
})

const said = (text: string): RecordEventBody => ({ type: 'user-said', text })

const noticed = (): RecordEventBody => ({
  type: 'agent-ended',
  agentId: toThreadId('thread-child'),
  agentType: 'Explore',
  intent: 'find the router',
  status: EAgentStatus.Finished,
  prose: 'found it',
  turns: 1,
  toolCalls: 0,
  relayed: false,
})

describe('splitWindowOf', () => {
  it('is empty for a thread with no events after the boundary', () => {
    const window = splitWindowOf(eventsOf([{ type: 'rotated', handoff: 'the brief' }]))

    expect(window.points).toEqual([])
    expect(window.weight).toBe(0)
  })

  it('measures a point in percent of the context weight, not of the event count', () => {
    const window = splitWindowOf(
      eventsOf([reply(500), said('o'.repeat(100)), reply(500), said('p'.repeat(100)), reply(500)]),
    )
    const messages = window.points.filter((point) => point.kind === ESplitKind.Message)

    expect(messages.map((point) => point.percent)).toEqual([29, 65])
    expect(window.weight).toBe(1_700)
  })

  it('carries the last operator request, the reply just before and the reply next', () => {
    const window = splitWindowOf(
      eventsOf([
        reply(500),
        said('first request'),
        reply(1_000),
        { type: 'assistant-said', parts: [{ type: 'text', text: 'the answer' }] },
        said('second request'),
        { type: 'assistant-said', parts: [{ type: 'text', text: 'the second answer' }] },
      ]),
    )
    const second = window.points.find((point) => point.arrived === 'second request')

    expect(second?.lastRequest).toBe('first request')
    expect(second?.before).toBe('the answer')
    expect(second?.next).toBe('the second answer')
  })

  it('marks a turn start, a notice and a step boundary as their own kinds', () => {
    const window = splitWindowOf(
      eventsOf([
        reply(400),
        { type: 'turn-started', turnId: 'one', cause: 'input' as never },
        reply(400),
        noticed(),
        reply(400),
        { type: 'assistant-said', parts: [{ type: 'text', text: 'a second reply' }] },
      ]),
    )

    expect(window.points.map((point) => point.kind)).toEqual([
      ESplitKind.Turn,
      ESplitKind.Notice,
      ESplitKind.Step,
    ])
  })

  it('starts the window after the latest rotation', () => {
    const window = splitWindowOf(
      eventsOf([
        said('before the rotation'),
        reply(100),
        { type: 'rotated', handoff: 'the brief' },
        reply(500),
        said('after the rotation'),
      ]),
    )

    expect(window.points.map((point) => point.arrived)).toEqual(['after the rotation'])
  })

  it('starts the window after the last summary', () => {
    const window = splitWindowOf(
      eventsOf([
        reply(500),
        said('summarised away'),
        reply(500),
        {
          type: 'history-summarised',
          fromSeq: 1,
          throughSeq: 3,
          anchor: ECompactionAnchor.Prefix,
          summary: 'what happened',
        },
        reply(500),
        said('after the summary'),
      ]),
    )

    expect(window.points.map((point) => point.arrived)).toEqual(['after the summary'])
  })

  it('counts a teammate message as a notice, not an operator message', () => {
    const window = splitWindowOf(
      eventsOf([
        reply(400),
        { type: 'user-said', via: EMessageOrigin.PeerAgent, text: 'the migration is green' },
        reply(400),
      ]),
    )

    expect(window.points.map((point) => point.kind)).toEqual([ESplitKind.Notice])
  })

  it('starts the window at the tail the last summary kept, not at its own event', () => {
    const window = splitWindowOf(
      eventsOf([
        said('summarised away'),
        reply(500),
        reply(500),
        reply(500),
        {
          type: 'history-summarised',
          fromSeq: 1,
          throughSeq: 1,
          anchor: ECompactionAnchor.Prefix,
          summary: 'what happened',
        },
        reply(500),
      ]),
    )

    expect(window.floor).toBe(1)
    expect(window.fromSeq).toBe(2)
    expect(window.weight).toBe(2_000)
    expect(window.points.map((point) => point.seq)).toEqual([3, 4, 6])
  })

  it('lets a rotation later than the summary win the floor', () => {
    const window = splitWindowOf(
      eventsOf([
        said('before'),
        { type: 'rotated', handoff: 'the brief' },
        reply(500),
        said('after the rotation'),
      ]),
    )

    expect(window.floor).toBe(2)
    expect(window.fromSeq).toBe(3)
  })

  it('offers a tool-safe step boundary when a run holds only tool calls', () => {
    const bodies: RecordEventBody[] = [said('go')]
    for (let index = 0; index < 6; index += 1) {
      const callId = toCallId(`call-${index}`)
      bodies.push({ type: 'tool-called', name: 'bash', callId, ordinal: 0 })
      bodies.push({ type: 'tool-result', name: 'bash', callId, output: 'y'.repeat(600) })
    }
    const window = splitWindowOf(eventsOf(bodies))
    const choice = fallbackSplitOf(window.points)

    expect(choice?.kind).toBe(ESplitKind.Step)
    expect(window.points.find((point) => point.seq === choice?.seq)?.toolOnly).toBe(true)
  })

  it('numbers only the points Jev can be asked about, and leaves a tool-only point unnumbered', () => {
    const bodies: RecordEventBody[] = [said('go'), reply(400)]
    for (let index = 0; index < 6; index += 1) {
      const callId = toCallId(`call-${index}`)
      bodies.push({ type: 'tool-called', name: 'bash', callId, ordinal: 0 })
      bodies.push({ type: 'tool-result', name: 'bash', callId, output: 'y'.repeat(600) })
      if (index === 2) bodies.push(reply(600))
    }
    const window = splitWindowOf(eventsOf(bodies))

    expect(
      window.points.filter((point) => point.toolOnly === true).map((point) => point.label),
    ).toEqual([0, 0, 0, 0, 0, 0])
    expect(
      window.points.filter((point) => point.toolOnly !== true).map((point) => point.label),
    ).toEqual([1, 2])
  })

  it('keeps two operator messages apart when agent work came between them', () => {
    const bodies: RecordEventBody[] = [
      said('first request'),
      { type: 'tool-called', name: 'read', callId: toCallId('call-1'), ordinal: 0 },
      { type: 'tool-result', name: 'read', callId: toCallId('call-1'), output: 'one' },
      { type: 'tool-called', name: 'read', callId: toCallId('call-2'), ordinal: 0 },
      { type: 'tool-result', name: 'read', callId: toCallId('call-2'), output: 'two' },
      said('second request'),
      reply(400),
    ]
    const window = splitWindowOf(eventsOf(bodies))
    const messages = window.points.filter((point) => point.kind === ESplitKind.Message)

    expect(messages.map((point) => point.arrived)).toEqual(['first request', 'second request'])
  })

  it('merges operator messages sent together with no work between them', () => {
    const window = splitWindowOf(
      eventsOf([reply(400), said('first request'), said('the rest of it')]),
    )
    const messages = window.points.filter((point) => point.kind === ESplitKind.Message)

    expect(messages.map((point) => point.arrived)).toEqual(['first request\nthe rest of it'])
  })

  it('gives a notice its own point once the agent worked after the turn start', () => {
    const window = splitWindowOf(
      eventsOf([
        reply(400),
        { type: 'turn-started', turnId: 'one', cause: 'input' as never },
        { type: 'assistant-said', parts: [{ type: 'reasoning', text: 'thinking' }] },
        noticed(),
        reply(400),
      ]),
    )

    expect(window.points.map((point) => point.kind)).toEqual([ESplitKind.Turn, ESplitKind.Notice])
  })

  it('absorbs a notice into the turn it woke, before any work after the start', () => {
    const window = splitWindowOf(
      eventsOf([
        reply(400),
        noticed(),
        { type: 'turn-started', turnId: 'one', cause: 'input' as never },
        { type: 'assistant-said', parts: [{ type: 'reasoning', text: 'thinking' }] },
        reply(400),
      ]),
    )

    expect(window.points.map((point) => point.kind)).toEqual([ESplitKind.Turn])
    expect(window.points[0]?.arrived).toBe('a sub-agent finished: found it')
  })

  it('says what work the events between two points did', () => {
    const events = eventsOf([
      reply(200),
      { type: 'tool-called', name: 'edit', callId: toCallId('call-1'), ordinal: 0 },
      { type: 'tool-result', name: 'edit', callId: toCallId('call-1'), output: 'ok' },
      { type: 'tool-called', name: 'read', callId: toCallId('call-2'), ordinal: 0 },
      { type: 'tool-result', name: 'read', callId: toCallId('call-2'), output: 'ok' },
      { type: 'tool-called', name: 'bash', callId: toCallId('call-3'), ordinal: 0 },
      { type: 'tool-result', name: 'bash', callId: toCallId('call-3'), output: 'ok' },
      said('next please'),
    ])
    const spaced = events.map((event, index) => ({
      ...event,
      at: new Date(Date.parse('2026-01-01T00:00:00.000Z') + index * 120_000).toISOString(),
    }))
    const facts = splitWindowOf(spaced).points.findLast(
      (point) => point.kind === ESplitKind.Message,
    )?.facts

    expect(facts).toMatchObject({ edits: 1, commands: 1, reads: 1, agents: 0 })
    expect(facts?.gapMinutes).toBeGreaterThan(0)
  })

  it('carries the task list the agent last wrote into the points after it', () => {
    const events = eventsOf([
      said('go'),
      {
        type: 'tool-called',
        name: 'task_write',
        callId: toCallId('call-1'),
        ordinal: 0,
        input: {
          tasks: [
            { text: 'read the parser', status: 'completed' },
            { text: 'ship the split', status: 'in_progress' },
          ],
        },
      },
      { type: 'tool-result', name: 'task_write', callId: toCallId('call-1'), output: 'ok' },
      reply(200),
      said('carry on'),
    ])
    const facts = splitWindowOf(events).points.findLast(
      (point) => point.kind === ESplitKind.Message,
    )?.facts

    expect(facts?.tasks).toBe('1 of 2 done, now: ship the split')
  })

  it('numbers the points oldest first so a question can name one', () => {
    const window = splitWindowOf(
      eventsOf([reply(400), said('one'), reply(400), reply(400), said('two')]),
    )

    expect(window.points.map((point) => point.label)).toEqual([1, 2, 3])
  })
})
