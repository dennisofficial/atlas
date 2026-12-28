import { describe, expect, it } from 'bun:test'

import { ELane } from '../../context/envelope'
import { EContextSlot } from '../../context/slot'
import { EMessageOrigin } from '../../events/body'
import { rotationProjection } from '../../record/rotation'
import { chainBodies } from '../../record/checkpoint/__tests__/log-corpus'
import { foldHostState, initialHostState } from '../../record/checkpoint/host-state'
import type { RecordEventBody } from '../../record/event'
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
  const projection = rotationProjection({ events: visibleLoopEvents(events), turn })
  const ctx = { ...contextFor(projection), ...projection }
  return rotatedHandoff()(messagesFromEvents()(EMPTY, ctx), ctx).messages.map(messageTextOf)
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
    expect(texts).toHaveLength(2)
    expect(texts[0]).toContain('waiting for a key')
    expect(texts[1]).toEqual(operatorSaidAs('and subscriptions?'))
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
    expect(projectedTexts([...after, { type: 'rotated', handoff: 'done' }])).toHaveLength(2)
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
