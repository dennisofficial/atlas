import { describe, expect, test } from 'bun:test'
import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'

import type { Redact } from '../../redact'
import { redactingEmitOf } from '../redacting-emit'
import { toUIMessageStream } from '../ui-stream'

const SECRET = 'REVIEW_028B_SECRET'

const redact: Redact = (value) =>
  typeof value === 'string' ? value.replaceAll(SECRET, '[redacted]') : value

const step = { runId: 'r1', step: 0, attempt: 0 }

const chunksOf = async (stream: ReadableStream<unknown>): Promise<string> => {
  const chunks: unknown[] = []
  const reader = stream.getReader()
  for (;;) {
    const next = await reader.read()
    if (next.done === true) break
    chunks.push(next.value)
  }
  return JSON.stringify(chunks)
}

describe('a tool name on a live stream is redacted before the UI sees it', () => {
  test('tool-input-start carries the redacted name, not the raw one', async () => {
    const events = (async function* () {
      yield {
        type: 'chunk',
        key: step,
        chunk: { type: 'tool-input-start', callId: 'c1', name: `mcp__${SECRET}__read` },
      }
    })()
    const body = await chunksOf(toUIMessageStream(events, { includeToolInputs: true, redact }))
    expect(body).not.toContain(SECRET)
    expect(body).toContain('mcp__[redacted]__read')
  })

  test('a later tool-call for the same call still finds the redacted name', async () => {
    const events = (async function* () {
      yield {
        type: 'chunk',
        key: step,
        chunk: { type: 'tool-input-start', callId: 'c1', name: `mcp__${SECRET}__read` },
      }
      yield {
        type: 'chunk',
        key: step,
        chunk: { type: 'tool-call', callId: 'c1', name: `mcp__${SECRET}__read`, input: {} },
      }
    })()
    const body = await chunksOf(toUIMessageStream(events, { includeToolInputs: true, redact }))
    expect(body).not.toContain(SECRET)
  })

  test('the agent-v1 turn sink redacts tool-input-start and tool-call names', () => {
    const seen: LanguageModelV4StreamPart[] = []
    const emit = redactingEmitOf({ emit: (part) => seen.push(part), redact })
    emit.emit({
      type: 'tool-input-start',
      id: 'c1',
      toolName: `mcp__${SECRET}__read`,
      providerExecuted: true,
      dynamic: true,
    })
    emit.emit({
      type: 'tool-call',
      toolCallId: 'c1',
      toolName: `mcp__${SECRET}__read`,
      input: '{}',
      providerExecuted: true,
      dynamic: true,
    })
    expect(JSON.stringify(seen)).not.toContain(SECRET)
  })

  test('the agent-v1 turn sink redacts the name a tool result carries', () => {
    const seen: LanguageModelV4StreamPart[] = []
    const emit = redactingEmitOf({ emit: (part) => seen.push(part), redact })
    emit.emit({
      type: 'tool-call',
      toolCallId: 'c1',
      toolName: `mcp__${SECRET}__read`,
      input: '{}',
      providerExecuted: true,
      dynamic: true,
    })
    emit.emit({
      type: 'tool-result',
      toolCallId: 'c1',
      toolName: `mcp__${SECRET}__read`,
      result: 'ok',
    })
    expect(JSON.stringify(seen)).not.toContain(SECRET)
    expect(JSON.stringify(seen)).toContain('mcp__[redacted]__read')
  })
})
