import { expect, test } from 'bun:test'

import { redactValues } from '../redact'
import { uiMessagesOf } from '../vercel/messages'
import { toUIMessageStream } from '../vercel/ui-stream'
import { messageChunks } from '../vercel/ui-chunks'

const stamp = { threadId: 'trip', runId: 'r1', depth: 0, at: '2026-12-20T00:00:00.000Z' }
const called = {
  ...stamp,
  type: 'tool-called',
  id: 'row-1',
  seq: 1,
  callId: 'c1',
  name: 'final_answer',
  input: { answer: 'PRIVATE_OUTPUT' },
}
const result = {
  ...stamp,
  type: 'tool-result',
  id: 'row-2',
  seq: 2,
  callId: 'c1',
  name: 'final_answer',
  output: { answer: 'PRIVATE_OUTPUT' },
}
const source = async function* () {
  yield called
  yield result
}
const redact = redactValues(['PRIVATE_OUTPUT'])

test('uiMessagesOf redacts typed output metadata', async () => {
  const messages = await uiMessagesOf(source(), { redact })
  expect(JSON.stringify(messages)).not.toContain('PRIVATE_OUTPUT')
})

test('live UI stream redacts typed output metadata', async () => {
  const chunks: unknown[] = []
  for await (const chunk of toUIMessageStream(source(), { redact })) chunks.push(chunk)
  expect(JSON.stringify(chunks)).not.toContain('PRIVATE_OUTPUT')
})

test('stored chunk emission redacts typed output metadata', () => {
  const chunks = messageChunks({
    message: {
      id: 'r1',
      role: 'assistant',
      parts: [],
      metadata: { output: { answer: 'PRIVATE_OUTPUT' } },
    },
    redact,
  })
  expect(JSON.stringify(chunks)).not.toContain('PRIVATE_OUTPUT')
})

test('second failed turn still emits an error after an earlier provider error chunk', async () => {
  const events = async function* () {
    yield {
      type: 'chunk',
      key: { runId: 'r1', step: 0, attempt: 0 },
      chunk: { type: 'error', message: 'first failure' },
    }
    yield { type: 'turn-end', outcome: { status: 'failed', runId: 'r1', message: 'first failure' } }
    yield {
      type: 'turn-end',
      outcome: { status: 'failed', runId: 'r2', message: 'second failure' },
    }
  }
  const chunks: Array<{ type: string }> = []
  for await (const chunk of toUIMessageStream(events())) chunks.push(chunk)
  expect(chunks.filter((chunk) => chunk.type === 'error')).toHaveLength(2)
})
