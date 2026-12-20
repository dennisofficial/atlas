import { describe, expect, test } from 'bun:test'

import type { AgentEvent } from '../events'
import { applyEventPolicy, applyEventPolicyToEvents } from '../event-policy'
import { httpEventSink } from '../remote/sink'
import { toUIMessageStream } from '../vercel/ui-stream'
import { INPUT_SUMMARY, policy, recorderFetch, SENTINEL } from './event-policy-fixture'

const step = { runId: 'run-1', step: 1, attempt: 0 }

const chunk = (value: Extract<AgentEvent, { type: 'chunk' }>['chunk']): AgentEvent => ({
  type: 'chunk',
  key: step,
  chunk: value,
})

const toolCall = chunk({ type: 'tool-call', callId: 'c1' as never, name: 'read', input: SENTINEL })

const inputDelta = chunk({ type: 'tool-input-delta', callId: 'c1' as never, text: SENTINEL })

const reasoning = chunk({ type: 'reasoning-delta', id: 'r1', text: 'thinking' })

describe('applyEventPolicy', () => {
  test('drops streamed tool input unless raw inputs are included', () => {
    const withheld = applyEventPolicy(policy)
    expect(withheld(inputDelta)).toEqual([])
    expect(applyEventPolicy({ includeToolInputs: true })(inputDelta)).toEqual([inputDelta])
  })

  test('summarises a tool call chunk and marks it', () => {
    const [outward] = applyEventPolicy(policy)(toolCall)
    expect(JSON.stringify(outward)).not.toContain(SENTINEL)
    expect((outward as { chunk: { input: unknown } }).chunk.input).toEqual(INPUT_SUMMARY)
    expect((outward as { policy?: unknown }).policy).toEqual({ input: 'summary' })
  })

  test('drops reasoning unless it is included', () => {
    expect(applyEventPolicy(policy)(reasoning)).toEqual([])
    expect(applyEventPolicy({ includeReasoning: true })(reasoning)).toEqual([reasoning])
  })

  test('drops a user message by default and keeps it when included', () => {
    const said = {
      type: 'event',
      event: { type: 'user-said', text: SENTINEL },
    } as unknown as AgentEvent
    expect(applyEventPolicy({})(said)).toEqual([])
    expect(applyEventPolicy({ includeUserMessages: true })(said)).toEqual([said])
    expect(applyEventPolicy({ includeUserMessages: () => undefined })(said)).toEqual([])
  })

  test('keeps only the approved part of a summarised user message', () => {
    const said = {
      type: 'event',
      event: {
        type: 'user-said',
        text: SENTINEL,
        sender: { session: 'slack' },
        images: [{ mediaType: 'image/png', path: SENTINEL, data: SENTINEL }],
      },
    } as unknown as AgentEvent
    const [outward] = applyEventPolicy({
      includeUserMessages: () => ({ type: 'data-summary', data: { summary: 'safe' } }),
    })(said)
    expect(JSON.stringify(outward)).not.toContain(SENTINEL)
    expect(JSON.stringify(outward)).toContain('"text":""')
    expect((outward as { event?: { policy?: unknown } }).event?.policy).toEqual({
      userMessage: 'summary',
      part: { type: 'data-summary', data: { summary: 'safe' } },
    })
  })

  test('neutralises error text when it is withheld', () => {
    const failed = {
      type: 'turn-end',
      outcome: { status: 'failed', runId: 'run-1', message: SENTINEL, cause: new Error(SENTINEL) },
    } as unknown as AgentEvent
    const [outward] = applyEventPolicy({ includeErrorText: false })(failed)
    expect(JSON.stringify(outward)).not.toContain(SENTINEL)
    expect(JSON.stringify(outward)).toContain('The failure was withheld.')
    const [kept] = applyEventPolicy({})(failed)
    expect(JSON.stringify(kept)).toContain(SENTINEL)
  })

  test('applies to an array as one egress', () => {
    const outward = applyEventPolicyToEvents({
      events: [reasoning, toolCall, inputDelta],
      policy,
    })
    expect(JSON.stringify(outward)).not.toContain(SENTINEL)
  })
})

describe('a policy-filtered live stream', () => {
  test('carries no sentinel and no raw input delta', async () => {
    const bodies: string[] = []
    const sink = httpEventSink({
      url: 'http://app.test/events',
      streamId: 'thread-1',
      intervalMs: 1,
      retries: 0,
      policy,
      fetch: recorderFetch(bodies),
    })
    sink.push(inputDelta as never)
    sink.push(toolCall as never)
    await sink.close()
    expect(bodies.join('')).not.toContain(SENTINEL)
    expect(bodies.join('')).not.toContain('tool-input-delta')
    expect(bodies.join('')).toContain('input withheld')
  })

  test('shows a summary without calling the reader function again', async () => {
    const [marked] = applyEventPolicy(policy)(toolCall)
    const stream = toUIMessageStream(
      (async function* () {
        yield marked as { type: string }
        yield { type: 'turn-end' }
      })(),
      {
        includeToolInputs: () => {
          throw new Error('the reader must not summarise a summary')
        },
      },
    )
    const chunks: unknown[] = []
    const reader = stream.getReader()
    for (;;) {
      const next = await reader.read()
      if (next.done === true) break
      chunks.push(next.value)
    }
    const available = chunks.find(
      (value) =>
        typeof value === 'object' &&
        value !== null &&
        'type' in value &&
        value.type === 'tool-input-available',
    )
    expect(JSON.stringify(available)).toContain('input withheld')
  })
})

describe('without a policy', () => {
  const recorded = [
    {
      type: 'event',
      event: {
        id: 'e1',
        seq: 1,
        threadId: 't1',
        runId: 'r1',
        depth: 0,
        at: '2026-12-20T00:00:00Z',
        type: 'user-said',
        text: SENTINEL,
        requestId: 'm-1',
      },
    },
    {
      type: 'event',
      event: {
        id: 'e2',
        seq: 2,
        threadId: 't1',
        runId: 'r1',
        depth: 0,
        at: '2026-12-20T00:00:01Z',
        type: 'assistant-said',
        parts: [
          { type: 'reasoning', text: SENTINEL },
          { type: 'text', text: 'hi' },
        ],
      },
    },
    {
      type: 'event',
      event: {
        id: 'e3',
        seq: 3,
        threadId: 't1',
        runId: 'r1',
        depth: 0,
        at: '2026-12-20T00:00:02Z',
        type: 'tool-called',
        callId: 'c1',
        name: 'read',
        ordinal: 0,
        input: { path: SENTINEL },
      },
    },
    {
      type: 'event',
      event: {
        id: 'e4',
        seq: 4,
        threadId: 't1',
        runId: 'r1',
        depth: 0,
        at: '2026-12-20T00:00:03Z',
        type: 'tool-result',
        callId: 'c1',
        name: 'read',
        output: { body: SENTINEL },
        envelopeBody: SENTINEL,
        modelParts: [{ type: 'text', text: SENTINEL }],
      },
    },
    inputDelta,
    toolCall,
    { type: 'tool-output', output: { callId: 'c1', stream: 'stdout', text: SENTINEL } },
    { type: 'stream-error', message: SENTINEL, dropped: 2 },
    {
      type: 'turn-end',
      outcome: { status: 'failed', runId: 'r1', message: SENTINEL, cause: { text: SENTINEL } },
    },
  ] as unknown as { type: string }[]

  test('every event reaches the wire exactly as the loop emitted it', async () => {
    const bodies: string[] = []
    const sink = httpEventSink({
      url: 'http://app.test/events',
      streamId: 't1',
      fetch: recorderFetch(bodies),
      retries: 0,
    })
    for (const event of recorded) sink.push(event)
    await sink.close()
    const sent = bodies.flatMap((body) => (JSON.parse(body) as { events: unknown[] }).events)
    expect(sent).toEqual(JSON.parse(JSON.stringify(recorded)))
  })
})
