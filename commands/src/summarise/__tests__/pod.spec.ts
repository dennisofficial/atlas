import { describe, expect, it } from 'bun:test'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  chainEvents,
  ECompactionAnchor,
  EMessageOrigin,
  EModelPurpose,
  SUMMARY_REFUSAL_CANNOT,
  SUMMARY_REFUSAL_NOTHING,
  stepVisibility,
  toRunId,
  toThreadId,
  visibleLoopEvents,
  type Event,
  type EventDraft,
  type ModelPort,
  type RecordBody,
  type RecordEvent,
  type VisibilityState,
} from '@dltech/atlas-core'

import {
  REFUSAL_EMPTY_SUMMARY,
  REFUSAL_NO_MODEL,
  REFUSAL_SUMMARY_FAILED,
  summariseHandler,
} from '../pod'
import { CARRIED_REQUEST_HEADING } from '../write'
import { eventsFrom, replied, said } from '../../rewind/__tests__/fixture'

const conversation = () =>
  eventsFrom([said('first'), replied('one'), said('second'), replied('two')])

const run = async ({
  throughSeq,
  model,
  visibleEvents = conversation,
  logEvents = () => [],
  visibility = () => ({ spans: [] }),
}: {
  throughSeq?: number | undefined
  model?: ModelPort | undefined
  visibleEvents?: () => readonly Event[]
  logEvents?: () => readonly RecordEvent[]
  visibility?: () => VisibilityState
}) => {
  const appended: (EventDraft | RecordBody)[] = []
  const result = await summariseHandler({
    args: throughSeq === undefined ? {} : { throughSeq },
    sessionId: 's1',
    inboxId: 7,
    model,
    visibleEvents,
    logEvents,
    visibility,
    runningChildren: () => 0,
    runningAgents: () => [],
    append: async (drafts) => {
      appended.push(...drafts)
    },
    log: () => undefined,
  })
  return { appended, result }
}

describe('summariseHandler', () => {
  it('appends the model text as a prefix summary and sends the range as one user message', async () => {
    const model = new ScriptedModel([{ text: '  the notes  ' }])
    const { appended, result } = await run({ throughSeq: 2, model })
    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 2,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the notes',
        inboxId: 7,
      },
    ])
    const request = model.requests[0]
    expect(request?.tools).toEqual([])
    expect(request?.call?.purpose).toBe(EModelPurpose.Summary)
    expect(request?.assembled.messages).toHaveLength(1)
    expect(JSON.stringify(request?.assembled.messages[0]?.message)).toContain('Operator: first')
    expect(JSON.stringify(request?.assembled.messages[0]?.message)).not.toContain('second')
  })

  it('defaults to everything before the last message', async () => {
    const model = new ScriptedModel([{ text: 'the notes' }])
    const { appended, result } = await run({ model })
    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 2,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the notes',
        inboxId: 7,
      },
    ])
    expect(JSON.stringify(model.requests[0]?.assembled.messages[0]?.message)).not.toContain(
      'second',
    )
  })

  it('refuses the default with no message of its own', async () => {
    const model = new ScriptedModel([{ text: 'the notes' }])
    const { appended, result } = await run({
      model,
      visibleEvents: () => eventsFrom([replied('one')]),
    })
    expect(result).toEqual({ kind: 'refused', reason: SUMMARY_REFUSAL_NOTHING })
    expect(appended).toEqual([])
    expect(model.requests).toHaveLength(0)
  })

  it('refuses the default when nothing comes before the first message', async () => {
    const model = new ScriptedModel([{ text: 'the notes' }])
    const { appended, result } = await run({
      model,
      visibleEvents: () => eventsFrom([said('only'), replied('one')]),
    })
    expect(result).toEqual({ kind: 'refused', reason: SUMMARY_REFUSAL_NOTHING })
    expect(appended).toEqual([])
    expect(model.requests).toHaveLength(0)
  })

  it('refuses without a model', async () => {
    const { appended, result } = await run({ throughSeq: 2 })
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_NO_MODEL })
    expect(appended).toEqual([])
  })

  it('refuses a guard failure without calling the model', async () => {
    const model = new ScriptedModel([{ text: 'x' }])
    const { appended, result } = await run({ throughSeq: 1, model })
    expect(result).toEqual({ kind: 'refused', reason: SUMMARY_REFUSAL_CANNOT })
    expect(appended).toEqual([])
    expect(model.requests).toHaveLength(0)
  })

  it('refuses an empty answer', async () => {
    const { appended, result } = await run({
      throughSeq: 2,
      model: new ScriptedModel([{ text: ' ' }]),
    })
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_EMPTY_SUMMARY })
    expect(appended).toEqual([])
  })

  it('refuses when the model throws', async () => {
    const model = new ScriptedModel([{ throws: new Error('boom') }])
    const { result } = await run({ throughSeq: 2, model })
    expect(result).toEqual({ kind: 'refused', reason: `${REFUSAL_SUMMARY_FAILED}: boom` })
  })

  it('keeps the operator exchange word for word in the stored summary', async () => {
    const bodies = [
      { type: 'user-said' as const, text: 'the request' },
      { type: 'assistant-said' as const, parts: [{ type: 'text' as const, text: '1. the list' }] },
      { type: 'user-said' as const, text: '1. Yes' },
      {
        type: 'user-said' as const,
        via: EMessageOrigin.PeerAgent,
        text: 'a teammate wrote',
      },
    ]
    const records = chainEvents({
      threadId: toThreadId('thread-1'),
      runId: toRunId('run-1'),
      epoch: 1,
      at: '2026-01-01T00:00:00.000Z',
      bodies,
    })
    const model = new ScriptedModel([{ text: 'the notes' }])
    const { appended, result } = await run({
      throughSeq: 3,
      model,
      visibleEvents: () => visibleLoopEvents(records),
      logEvents: () => records,
    })

    expect(result).toEqual({ kind: 'done' })
    const summary = appended[0]
    expect(summary?.type).toBe('history-summarised')
    const text = summary?.type === 'history-summarised' ? summary.summary : ''
    expect(text).toContain('the notes')
    expect(text).toContain(CARRIED_REQUEST_HEADING)
    expect(text).toContain('Operator: 1. Yes')
    expect(text).toContain('Atlas: 1. the list')
    const sent = JSON.stringify(model.requests[0]?.assembled.messages[0]?.message)
    expect(sent).toContain('Do not repeat them in the summary')
    expect(sent).toContain('Operator: 1. Yes')
  })

  it('does not carry a message that a rewind removed', async () => {
    const bodies = [
      { type: 'user-said' as const, text: 'the request' },
      { type: 'user-said' as const, text: 'the rewound message' },
      { type: 'history-rewound' as const, toSeq: 1 },
      {
        type: 'agent-reported' as const,
        agentId: toThreadId('thread-sub'),
        agentType: 'teammate',
        intent: 'keep working',
        prose: 'a first report',
      },
      { type: 'assistant-said' as const, parts: [{ type: 'text' as const, text: 'the answer' }] },
      {
        type: 'user-said' as const,
        via: EMessageOrigin.PeerAgent,
        text: 'a teammate wrote',
      },
    ]
    const records = chainEvents({
      threadId: toThreadId('thread-1'),
      runId: toRunId('run-1'),
      epoch: 1,
      at: '2026-01-01T00:00:00.000Z',
      bodies,
    })
    const model = new ScriptedModel([{ text: 'the notes' }])
    const { result } = await run({
      throughSeq: 5,
      model,
      visibleEvents: () => visibleLoopEvents(records),
      logEvents: () => records,
      visibility: () => records.reduce(stepVisibility, { spans: [] }),
    })

    expect(result).toEqual({ kind: 'done' })
    const sent = JSON.stringify(model.requests[0]?.assembled.messages[0]?.message)
    expect(sent).toContain('Operator: the request')
    expect(sent).not.toContain('the rewound message')
  })

  it('refuses unparsable args', async () => {
    const result = await summariseHandler({
      args: { throughSeq: 'x' },
      sessionId: 's1',
      inboxId: 7,
      visibleEvents: conversation,
      logEvents: () => [],
      visibility: () => ({ spans: [] }),
      runningChildren: () => 0,
      runningAgents: () => [],
      append: async () => undefined,
      log: () => undefined,
    })
    expect(result.kind).toBe('refused')
  })
})
