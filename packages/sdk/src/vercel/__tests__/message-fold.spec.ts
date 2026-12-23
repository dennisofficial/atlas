import { expect, test } from 'bun:test'
import type { UIMessageChunk } from 'ai'

import { messagesOfFoldedChunks } from '../message-fold'
import { messagesOfChunks } from '../resume-stream'
import { assistant, chunk, framesOf, messagesOf, storedRow, turnEnd } from './resume-fixture'
import { matrixOptions, redactingOptions, matrixRows } from './resume-matrix-rows'

const optionSets = [
  { name: 'every option on', options: matrixOptions },
  { name: 'redacted text', options: redactingOptions },
  {
    name: 'nothing but text',
    options: { includeReasoning: false, includeToolInputs: false, includeToolResults: false },
  },
  { name: 'user markers without an id', options: { includeUserMessages: true } },
]

test('the fold draws the same messages as the AI SDK reader', async () => {
  for (const { name, options } of optionSets) {
    const frames = await framesOf({ rows: matrixRows, options })
    expect({ name, messages: await messagesOfChunks(frames.map((frame) => frame.chunk)) }).toEqual({
      name,
      messages: await messagesOf(frames),
    })
  }
})

test('the fold draws the same messages from a stream that ends mid-message', async () => {
  const rows = [assistant(1, 'started'), assistant(2, 'and more')]
  const frames = await framesOf({ rows, options: matrixOptions })
  for (let end = 1; end <= frames.length; end += 1) {
    const kept = frames.slice(0, end).map((frame) => frame.chunk)
    expect({ end, messages: await messagesOfFoldedChunks(kept) }).toEqual({
      end,
      messages: await messagesOf(frames.slice(0, end)),
    })
  }
})

test('the fold keeps every message of a long alternating log in order', async () => {
  const rows = Array.from({ length: 40 }, (_, index) =>
    index % 2 === 0 ? assistant(index + 1, `text ${String(index)}`) : turnEnd(index + 1),
  )
  const frames = await framesOf({ rows, options: matrixOptions })
  const folded = await messagesOfFoldedChunks(frames.map((frame) => frame.chunk))
  expect(folded).toEqual(await messagesOf(frames))
  expect(folded.map((message) => message.id)).toEqual([...new Set(folded.map((m) => m.id))])
})

test('the fold draws the same messages for streamed tool input, reasoning and a denial', async () => {
  const rows = [
    chunk(1, { type: 'tool-input-start', callId: 'c9', name: 'bash' }),
    chunk(2, { type: 'tool-input-delta', callId: 'c9', text: '{"command":' }),
    chunk(3, { type: 'tool-input-delta', callId: 'c9', text: '"ls"}' }),
    chunk(4, { type: 'tool-input-end', callId: 'c9' }),
    chunk(5, { type: 'reasoning-start', id: 'g1' }),
    chunk(6, { type: 'reasoning-delta', id: 'g1', text: 'thinking' }),
    chunk(7, { type: 'reasoning-end', id: 'g1' }),
    chunk(8, { type: 'tool-call', callId: 'c9', name: 'bash', input: { command: 'ls' } }),
    storedRow(9, { type: 'approval-requested', callId: 'c9', reason: 'approve?' }),
    storedRow(10, { type: 'tool-denied', callId: 'c9' }),
    assistant(11, 'after the denial'),
    turnEnd(12),
  ]
  for (const { name, options } of [{ name: 'raw input', options: matrixOptions }, ...optionSets]) {
    const frames = await framesOf({ rows, options })
    expect({
      name,
      messages: await messagesOfFoldedChunks(frames.map((frame) => frame.chunk)),
    }).toEqual({ name, messages: await messagesOf(frames) })
  }
})

test('the fold matches the reader when a part id is opened again', async () => {
  const chunks: UIMessageChunk[] = [
    { type: 'start', messageId: 'm1' },
    { type: 'text-start', id: 't1' },
    { type: 'text-delta', id: 't1', delta: 'a' },
    { type: 'text-start', id: 't1' },
    { type: 'text-delta', id: 't1', delta: 'b' },
    { type: 'text-end', id: 't1' },
    { type: 'message-metadata', messageMetadata: { error: 'boom' } },
    { type: 'finish', finishReason: 'stop' },
  ]
  const frames = chunks.map((chunk, index) => ({ id: `f${String(index)}`, chunk }))
  expect(await messagesOfFoldedChunks(chunks)).toEqual(await messagesOf(frames))
})

test('the fold refuses a chunk it cannot draw instead of dropping it', async () => {
  const chunks: UIMessageChunk[] = [
    { type: 'start', messageId: 'm1' },
    { type: 'source-url', sourceId: 's1', url: 'https://x.test' },
  ]
  expect(messagesOfFoldedChunks(chunks)).rejects.toThrow(/source-url/)
})
