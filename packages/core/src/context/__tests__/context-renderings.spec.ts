import { describe, expect, it } from 'bun:test'

import { log } from '../../assembly/__tests__/log-fixture'
import type { EventDraft } from '../../events/body'
import { toCallId } from '../../events/ids'
import { carriedContextIds, contextRenderingsOf, EContextRendering } from '../supersede'

const loaded = (args: { slot: string; key: string; content: string }): EventDraft => ({
  type: 'context-loaded',
  slot: args.slot,
  key: args.key,
  content: args.content,
})

const plan = (content: string): EventDraft =>
  loaded({ slot: 'plan', key: 'additional-context', content })

const step: EventDraft = { type: 'assistant-said', parts: [{ type: 'text', text: 'ok' }] }

const renderingsOf = (drafts: readonly EventDraft[]) => [...contextRenderingsOf(log(drafts))]

describe('contextRenderingsOf', () => {
  it('renders a lone entry fresh', () => {
    expect(renderingsOf([plan('a')])).toEqual([['event-1', EContextRendering.Fresh]])
  })

  it('keeps a version the model saw and renders its successor as a replacement', () => {
    expect(renderingsOf([plan('a'), step, plan('b')])).toEqual([
      ['event-1', EContextRendering.Fresh],
      ['event-3', EContextRendering.Replacement],
    ])
  })

  it('counts a tool call as a model step', () => {
    const called: EventDraft = {
      type: 'tool-called',
      callId: toCallId('call-1'),
      name: 'bash',
      input: {},
      ordinal: 0,
    }

    expect(renderingsOf([plan('a'), called, plan('b')])).toEqual([
      ['event-1', EContextRendering.Fresh],
      ['event-3', EContextRendering.Replacement],
    ])
  })

  it('drops a version superseded before any model step, and renders the next one fresh', () => {
    expect(renderingsOf([plan('a'), { type: 'user-said', text: 'hi' }, plan('b')])).toEqual([
      ['event-3', EContextRendering.Fresh],
    ])
  })

  it('replaces the last seen version when the versions between were never seen', () => {
    expect(renderingsOf([plan('a'), step, plan('b'), plan('c')])).toEqual([
      ['event-1', EContextRendering.Fresh],
      ['event-4', EContextRendering.Replacement],
    ])
  })

  it('marks a retirement of a seen version, and renders nothing for an unseen one', () => {
    expect(renderingsOf([plan('a'), step, plan('')])).toEqual([
      ['event-1', EContextRendering.Fresh],
      ['event-3', EContextRendering.Retirement],
    ])
    expect(renderingsOf([plan('a'), plan('')])).toEqual([])
  })

  it('renders a version after a seen retirement fresh, since nothing it replaces is live', () => {
    expect(renderingsOf([plan('a'), step, plan(''), step, plan('b')])).toEqual([
      ['event-1', EContextRendering.Fresh],
      ['event-3', EContextRendering.Retirement],
      ['event-5', EContextRendering.Fresh],
    ])
  })

  it('renders A again after B, since the log holds A as a new event', () => {
    expect(renderingsOf([plan('a'), step, plan('b'), step, plan('a')])).toEqual([
      ['event-1', EContextRendering.Fresh],
      ['event-3', EContextRendering.Replacement],
      ['event-5', EContextRendering.Replacement],
    ])
  })

  it('keeps chains of different keys apart', () => {
    const other = loaded({ slot: 'plan', key: 'other', content: 'x' })

    expect(Object.fromEntries(renderingsOf([plan('a'), other, step, plan('b')]))).toEqual({
      'event-1': EContextRendering.Fresh,
      'event-2': EContextRendering.Fresh,
      'event-4': EContextRendering.Replacement,
    })
  })

  it('keeps the decision for earlier versions when later events arrive', () => {
    const before = renderingsOf([plan('a'), step, plan('b')])
    const after = renderingsOf([plan('a'), step, plan('b'), step, plan('c')])

    expect(after.slice(0, before.length)).toEqual(before)
  })
})

describe('carriedContextIds', () => {
  it('carries only the latest non-empty version of each block', () => {
    const events = log([
      loaded({ slot: 'plan', key: 'k', content: 'a' }),
      loaded({ slot: 'plan', key: 'k', content: 'b' }),
      loaded({ slot: 'access', key: 'k', content: 'x' }),
      loaded({ slot: 'access', key: 'k', content: '' }),
    ])

    expect([...carriedContextIds(events)]).toEqual(['event-2'])
  })
})
