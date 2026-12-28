import { describe, expect, it } from 'bun:test'

import { ELane } from '../../context/envelope'
import { EContextSlot } from '../../context/slot'
import { ECompactionAnchor, EMessageOrigin } from '../../events/body'
import { toCallId } from '../../events/ids'
import { decodeHostState, encodeHostState } from '../../record/checkpoint/codec'
import { rotationProjection } from '../../record/rotation'
import { chainBodies } from '../../record/checkpoint/__tests__/log-corpus'
import { foldHostState, initialHostState } from '../../record/checkpoint/host-state'
import { foldKeyOf } from '../../record/checkpoint/key'
import type { TurnFold } from '../../record/checkpoint/folds/f05-turn'
import type { RecordEvent } from '../../record/event'
import { EInputConsumed, type RecordEventBody } from '../../record/event'
import { visibleLoopEvents } from '../../record/loop-events'
import { ETurnCause, ETurnEndedBy, ETurnOutcome } from '../../record/turns'
import type { Assembled, AssembledMessage } from '../assembled'
import { messagesFromEvents } from '../rules/messages-from-events'
import { rotatedHandoff } from '../rules/rotated-handoff'
import { contextFor, log, operatorSaidAs } from './log-fixture'

const EMPTY: Assembled = { system: [], messages: [] }

type Entry = { events: ReturnType<typeof log> }

const messageTextOf = (entry: AssembledMessage): string => {
  const content = entry.message.content
  const parts = Array.isArray(content) ? content : [content]
  return parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
}

const assembledWith = ({ events }: Entry): Assembled => {
  const ctx = contextFor({ events })
  return rotatedHandoff()(messagesFromEvents()(EMPTY, ctx), ctx)
}

const textOf = (assembled: Assembled): string => assembled.messages.map(messageTextOf).join('\n')

const projectedTexts = (bodies: RecordEventBody[]): string[] => {
  const events = chainBodies(bodies)
  const { turn } = foldHostState({ state: initialHostState, events })
  return textsOfProjection({ events, turn })
}

const textsOfProjection = (args: { events: readonly RecordEvent[]; turn: TurnFold }): string[] => {
  const projection = rotationProjection({ events: visibleLoopEvents(args.events), turn: args.turn })
  const ctx = { ...contextFor(projection), ...projection }
  return rotatedHandoff()(messagesFromEvents()(EMPTY, ctx), ctx).messages.map(messageTextOf)
}

const projectedTextsRounded = (bodies: RecordEventBody[]): string[] => {
  const events = chainBodies(bodies)
  const version = foldKeyOf({ views: [] })
  const encoded = encodeHostState(foldHostState({ state: initialHostState, events }))
  const decoded = decodeHostState({
    json: encoded.json,
    digest: encoded.digest,
    foldVersion: version,
    expected: version,
  })
  return decoded === undefined ? [] : textsOfProjection({ events, turn: decoded.turn })
}

describe('rotatedHandoff', () => {
  it('leaves the request alone when the thread never rotated', () => {
    const events = log([{ type: 'user-said', text: 'hello' }])
    const before = messagesFromEvents()(EMPTY, contextFor({ events }))

    expect(rotatedHandoff()(before, contextFor({ events }))).toBe(before)
  })

  it('opens the request with the brief and keeps what landed after the boundary', () => {
    const events = log([
      { type: 'user-said', text: 'before the boundary' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'also before' }] },
      { type: 'rotated', handoff: 'the plan, the files and the branch' },
      { type: 'user-said', text: 'carry on' },
    ])
    const assembled = assembledWith({ events })
    const text = textOf(assembled)

    expect(assembled.messages[0]?.message.role).toBe('user')
    expect(text).toContain('the plan, the files and the branch')
    expect(text).toContain('$ATLAS_CONTEXT_DIR survives rotation')
    expect(text).toContain('plan.md')
    expect(text).toContain('decisions.md')
    expect(text).toContain('evidence/')
    expect(text).toContain('carry on')
  })

  it('keeps the last operator message and the reply it answers word for word', () => {
    const texts = projectedTexts([
      { type: 'user-said', text: 'before the boundary' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'also before' }] },
      { type: 'rotated', handoff: 'the plan, the files and the branch' },
      { type: 'user-said', text: 'carry on' },
    ])

    expect(texts[1]).toEqual(operatorSaidAs('before the boundary'))
    expect(texts[2]).toEqual('also before')
    expect(texts[3]).toEqual(operatorSaidAs('carry on'))
  })

  it('keeps the question and follow-up together, with a stable prefix through turn end', () => {
    const before: RecordEventBody[] = [
      { type: 'turn-started', turnId: 'one', cause: ETurnCause.Input },
      { type: 'user-said', text: 'earlier turn' },
      {
        type: 'turn-ended',
        turnId: 'one',
        outcome: ETurnOutcome.Completed,
        by: ETurnEndedBy.Agent,
      },
      { type: 'turn-started', turnId: 'two', cause: ETurnCause.Input },
      { type: 'user-said', text: 'Will legacy products be safe?' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'I will check.' }] },
      { type: 'user-said', text: 'and subscriptions?' },
      { type: 'user-said', via: EMessageOrigin.PeerAgent, text: 'peer report' },
      { type: 'user-said', lane: ELane.Untrusted, text: 'external content' },
      { type: 'rotated', handoff: 'waiting for a key' },
    ]
    const texts = projectedTexts(before)
    expect(texts).toHaveLength(3)
    expect(texts[0]).toContain('waiting for a key')
    expect(texts[1]).toEqual('I will check.')
    expect(texts[2]).toEqual(operatorSaidAs('and subscriptions?'))
    const after: RecordEventBody[] = [
      ...before,
      { type: 'assistant-said', parts: [{ type: 'text', text: 'answer' }] },
      {
        type: 'turn-ended',
        turnId: 'two',
        outcome: ETurnOutcome.Completed,
        by: ETurnEndedBy.Agent,
      },
      { type: 'user-said', text: 'new' },
    ]
    expect(projectedTexts(after)).toEqual([...texts, 'answer', operatorSaidAs('new')])
    expect(projectedTexts([...after, { type: 'rotated', handoff: 'done' }])).toHaveLength(3)
  })

  it('prepends exactly one brief when the thread rotated twice', () => {
    const events = log([
      { type: 'rotated', handoff: 'first brief' },
      { type: 'user-said', text: 'one' },
      { type: 'rotated', handoff: 'second brief' },
      { type: 'user-said', text: 'two' },
    ])
    const assembled = assembledWith({ events })
    const text = textOf(assembled)

    expect(text).toContain('second brief')
    expect(text).not.toContain('first brief')
    expect(
      assembled.messages.filter((entry) => messageTextOf(entry).includes('second brief')),
    ).toHaveLength(1)
  })
  it('keeps the context that is still current across the boundary, right after the brief', () => {
    const events = log([
      { type: 'user-said', text: 'before the boundary' },
      {
        type: 'context-loaded',
        slot: EContextSlot.McpInstructions,
        key: 'paper',
        content: 'Paper is a design tool.',
      },
      { type: 'rotated', handoff: 'the plan, the files and the branch' },
      { type: 'user-said', text: 'carry on' },
    ])
    const texts = assembledWith({ events }).messages.map(messageTextOf)

    expect(texts[0]).toContain('the plan, the files and the branch')
    expect(texts[1]).toContain('Paper is a design tool.')
    expect(texts[2]).toEqual(operatorSaidAs('carry on'))
    expect(texts.slice(1).every((text) => !text.includes('before the boundary'))).toBe(true)
  })

  it('carries the current context in the order the log recorded it', () => {
    const events = log([
      {
        type: 'context-loaded',
        slot: EContextSlot.UserInstructions,
        key: 'AGENTS.md',
        content: 'first',
      },
      { type: 'context-loaded', slot: EContextSlot.SkillListing, key: 'skills', content: 'second' },
      { type: 'rotated', handoff: 'the brief' },
      { type: 'user-said', text: 'carry on' },
    ])
    const texts = assembledWith({ events }).messages.map(messageTextOf)

    expect(texts[1]).toContain('first')
    expect(texts[2]).toContain('second')
    expect(texts[3]).toEqual(operatorSaidAs('carry on'))
  })

  it('keeps the operator message from an earlier turn and the reply it answers', () => {
    const bodies: RecordEventBody[] = [
      { type: 'turn-started', turnId: 'one', cause: ETurnCause.Input },
      { type: 'user-said', text: 'ship the migration' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'the migration is shipped' }] },
      {
        type: 'turn-ended',
        turnId: 'one',
        outcome: ETurnOutcome.Completed,
        by: ETurnEndedBy.Agent,
      },
      { type: 'rotated', handoff: 'the brief' },
    ]
    const texts = projectedTexts(bodies)

    expect(texts[1]).toEqual(operatorSaidAs('ship the migration'))
    expect(texts[2]).toEqual('the migration is shipped')
  })

  it('keeps the reply the operator answers before the operator message', () => {
    const bodies: RecordEventBody[] = [
      { type: 'turn-started', turnId: 'one', cause: ETurnCause.Input },
      { type: 'user-said', text: 'which two changes?' },
      { type: 'assistant-said', parts: [{ type: 'text', text: '1. Add the toggle\n2. Ship it' }] },
      {
        type: 'turn-ended',
        turnId: 'one',
        outcome: ETurnOutcome.Completed,
        by: ETurnEndedBy.Agent,
      },
      { type: 'rotated', handoff: 'the brief' },
      { type: 'user-said', text: '1. Yes\n2. Do it' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'on it' }] },
      { type: 'rotated', handoff: 'the next brief' },
    ]
    const texts = projectedTexts(bodies)

    expect(texts[0]).toContain('the next brief')
    expect(texts[1]).toEqual('1. Add the toggle\n2. Ship it')
    expect(texts[2]).toEqual(operatorSaidAs('1. Yes\n2. Do it'))
    expect(texts[3]).toEqual('on it')
  })

  it('finds the reply it answers even from before an earlier rotation', () => {
    const bodies: RecordEventBody[] = [
      { type: 'user-said', text: 'which two changes?' },
      { type: 'assistant-said', parts: [{ type: 'text', text: '1. Add the toggle\n2. Ship it' }] },
      { type: 'rotated', handoff: 'the first brief' },
      { type: 'user-said', text: '1. Yes\n2. Do it' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'done' }] },
      { type: 'rotated', handoff: 'the second brief' },
    ]
    const texts = projectedTexts(bodies)

    expect(texts[0]).toContain('the second brief')
    expect(texts[1]).toEqual('1. Add the toggle\n2. Ship it')
    expect(texts[2]).toEqual(operatorSaidAs('1. Yes\n2. Do it'))
    expect(texts[3]).toEqual('done')
  })

  it('carries the answered reply as text only', () => {
    const events = chainBodies([
      { type: 'user-said', text: 'which two changes?' },
      {
        type: 'assistant-said',
        parts: [
          { type: 'text', text: '1. Add the toggle\n2. Ship it' },
          { type: 'reasoning', text: 'weighing the two' },
        ],
      },
      { type: 'rotated', handoff: 'the brief' },
      { type: 'user-said', text: '1. Yes\n2. Do it' },
    ])
    const { turn } = foldHostState({ state: initialHostState, events })
    const projection = rotationProjection({ events: visibleLoopEvents(events), turn })
    const answered = projection.events.find(
      (event) => event.type === 'assistant-said' && event.seq < 3,
    )

    expect(answered?.type === 'assistant-said' ? answered.parts : []).toEqual([
      { type: 'text', text: '1. Add the toggle\n2. Ship it' },
    ])
  })

  it('keeps the operator message a summary hid, and the reply before it', () => {
    const bodies: RecordEventBody[] = [
      { type: 'assistant-said', parts: [{ type: 'text', text: '1. Add the toggle\n2. Ship it' }] },
      { type: 'user-said', text: '1. Yes\n2. Do it' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'working' }] },
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 3,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the first summary',
        auto: true,
      },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'the long run' }] },
      { type: 'rotated', handoff: 'the brief' },
    ]
    const events = chainBodies(bodies)
    const state = foldHostState({
      state: {
        ...initialHostState,
        visibility: {
          spans: [
            { createdAt: 4, fromSeq: 1, throughSeq: 3, keepSurvivors: true, keepTurns: false },
          ],
        },
      },
      events,
    })
    const projection = rotationProjection({ events: visibleLoopEvents(events), turn: state.turn })
    const ctx = { ...contextFor(projection), ...projection }
    const texts = rotatedHandoff()(messagesFromEvents()(EMPTY, ctx), ctx).messages.map(
      messageTextOf,
    )

    expect(texts[1]).toEqual('1. Add the toggle\n2. Ship it')
    expect(texts[2]).toEqual(operatorSaidAs('1. Yes\n2. Do it'))
    expect(texts[3]).toEqual('the long run')
  })

  it('keeps the exchange through two summaries in a row', () => {
    const bodies: RecordEventBody[] = [
      { type: 'assistant-said', parts: [{ type: 'text', text: '1. Add the toggle\n2. Ship it' }] },
      { type: 'user-said', text: '1. Yes\n2. Do it' },
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 2,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the first summary',
        auto: true,
      },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'the long run' }] },
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 4,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the second summary',
        auto: true,
      },
      { type: 'rotated', handoff: 'the brief' },
    ]
    const events = chainBodies(bodies)
    const state = foldHostState({
      state: {
        ...initialHostState,
        visibility: {
          spans: [
            { createdAt: 3, fromSeq: 1, throughSeq: 2, keepSurvivors: true, keepTurns: false },
            { createdAt: 5, fromSeq: 1, throughSeq: 4, keepSurvivors: true, keepTurns: false },
          ],
        },
      },
      events,
    })
    const projection = rotationProjection({ events: visibleLoopEvents(events), turn: state.turn })
    const ctx = { ...contextFor(projection), ...projection }
    const texts = rotatedHandoff()(messagesFromEvents()(EMPTY, ctx), ctx).messages.map(
      messageTextOf,
    )

    expect(texts[1]).toEqual('1. Add the toggle\n2. Ship it')
    expect(texts[2]).toEqual(operatorSaidAs('1. Yes\n2. Do it'))
  })

  it('carries the last reply with text when the operator stopped the agent in tool work', () => {
    const bodies: RecordEventBody[] = [
      { type: 'user-said', text: 'migrate the parser' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'reading the grammar first' }] },
      { type: 'tool-called', name: 'read', callId: toCallId('call-1'), ordinal: 0 },
      { type: 'input-consumed', inboxId: 1, consumed: EInputConsumed.Stop },
      { type: 'assistant-said', parts: [{ type: 'reasoning', text: 'weighing the next read' }] },
      { type: 'user-said', text: 'use the lexer instead' },
      { type: 'rotated', handoff: 'the brief' },
    ]

    expect(projectedTexts(bodies)).toEqual([
      expect.stringContaining('the brief'),
      'reading the grammar first',
      operatorSaidAs('use the lexer instead'),
    ])
    expect(projectedTextsRounded(bodies)).toEqual(projectedTexts(bodies))
  })

  it('does not bring back context the log has since replaced', () => {
    const events = log([
      {
        type: 'context-loaded',
        slot: EContextSlot.ProjectInstructions,
        key: 'AGENTS.md',
        content: 'the replaced instructions',
      },
      { type: 'rotated', handoff: 'the brief' },
      {
        type: 'context-loaded',
        slot: EContextSlot.ProjectInstructions,
        key: 'AGENTS.md',
        content: 'the current instructions',
      },
    ])
    const texts = assembledWith({ events }).messages.map(messageTextOf)

    expect(texts.join('\n')).toContain('the current instructions')
    expect(texts.join('\n')).not.toContain('the replaced instructions')
  })
})
