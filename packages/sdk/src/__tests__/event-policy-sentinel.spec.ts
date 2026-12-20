import { describe, expect, test } from 'bun:test'

import { uiMessagesOf } from '../index'
import { eventBatchHandler } from '../remote/server'
import { eventSource } from '../remote/source'
import { httpEventSink } from '../remote/sink'
import { applyEventPolicyToRows } from '../event-policy'
import type { ChatMessage } from '../vercel/chat-types'
import {
  agentOf,
  appendStore,
  INPUT_SUMMARY,
  policy,
  pumpOf,
  recorderFetch,
  RESULT_SUMMARY,
  SENTINEL,
} from './event-policy-fixture'

const toolPartsOf = (messages: readonly ChatMessage[]) =>
  messages.flatMap((message) =>
    message.parts.flatMap((part) => (part.type === 'dynamic-tool' ? [part] : [])),
  )

describe('an event policy on a live run', () => {
  test('keeps the sentinel out of every POST body and every projected part', async () => {
    const seen: string[] = []
    const agent = agentOf({ seen })
    const store = appendStore()
    const handler = eventBatchHandler({ append: store.append })
    const bodies: string[] = []
    const sink = httpEventSink({
      url: 'http://app.test/events',
      streamId: 'thread-1',
      intervalMs: 1,
      policy,
      fetch: recorderFetch(bodies, handler),
    })
    const pump = pumpOf({ agent, sink })

    await agent.send('go')
    await pump
    await sink.close()

    expect(bodies.length).toBeGreaterThan(0)
    expect(bodies.join('')).not.toContain(SENTINEL)
    expect(JSON.stringify(store.events())).not.toContain(SENTINEL)

    const messages = await uiMessagesOf(eventSource({ stored: store.events() }))
    expect(JSON.stringify(messages)).not.toContain(SENTINEL)

    const parts = toolPartsOf(messages)
    expect(parts.map((part) => part.input)).toEqual([INPUT_SUMMARY, INPUT_SUMMARY])
    expect(parts[0]?.state).toBe('output-available')
    expect(parts[0]?.state === 'output-available' ? parts[0].output : undefined).toEqual(
      RESULT_SUMMARY,
    )
    expect(parts[1]?.state).toBe('output-error')
    expect(parts[1]?.state === 'output-error' ? parts[1].errorText : '').toBe(
      'The failure was withheld.',
    )
  })

  test('keeps the loop stored input raw, so the tool replays from it', async () => {
    const seen: string[] = []
    const agent = agentOf({ seen })
    const sinks = httpEventSink({
      url: 'http://app.test/events',
      streamId: 'thread-1',
      intervalMs: 1,
      policy,
      fetch: recorderFetch([]),
    })
    const pump = pumpOf({ agent, sink: sinks })
    await agent.send('go')
    await pump
    await sinks.close()

    expect(seen).toEqual([SENTINEL, `${SENTINEL}.key`])
    expect(JSON.stringify(await agent.history())).toContain(SENTINEL)
    expect(
      JSON.stringify(applyEventPolicyToRows({ rows: await agent.history(), policy })),
    ).not.toContain(SENTINEL)
  })
})
