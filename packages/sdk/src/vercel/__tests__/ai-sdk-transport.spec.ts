import { describe, expect, test } from 'bun:test'
import { DefaultChatTransport, createUIMessageStreamResponse, type UIMessageChunk } from 'ai'

import type { RemoteFetch } from '../../remote/types'
import { toUIMessageStream } from '../ui-stream'
import type { UiStreamOptions } from '../ui-chunks'
import { call, storedRow } from './resume-fixture'

const readThroughAiSdk = async (args: {
  output: unknown
  options: UiStreamOptions
}): Promise<UIMessageChunk[]> => {
  const events = async function* () {
    yield call(1).event
    yield storedRow(2, {
      type: 'tool-result',
      name: 'bash',
      callId: 'c1',
      ...(args.output === undefined ? {} : { output: args.output }),
    }).event
  }
  const fetchStream: RemoteFetch = async () =>
    createUIMessageStreamResponse({ stream: toUIMessageStream(events(), args.options) })
  const transport = new DefaultChatTransport({
    api: 'https://x.test/chat',
    fetch: fetchStream as typeof fetch,
  })
  const stream = await transport.reconnectToStream({ chatId: 'chat' })
  if (stream === null) throw new Error('the stream did not open')
  const chunks: UIMessageChunk[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

describe("the AI SDK's own chat transport reads a tool call", () => {
  test('with the default options, which hide its input', async () => {
    const chunks = await readThroughAiSdk({ output: 'ok', options: {} })
    expect(chunks).toContainEqual({
      type: 'tool-input-available',
      toolCallId: 'c1',
      toolName: 'bash',
      input: null,
      dynamic: true,
    })
  })

  test('with its input shown', async () => {
    const chunks = await readThroughAiSdk({ output: 'ok', options: { includeToolInputs: true } })
    expect(chunks).toContainEqual(
      expect.objectContaining({ type: 'tool-input-available', input: { command: 'true' } }),
    )
  })

  test('that returned nothing', async () => {
    const chunks = await readThroughAiSdk({
      output: undefined,
      options: { includeToolInputs: true, includeToolResults: true },
    })
    expect(chunks).toContainEqual({ type: 'tool-output-available', toolCallId: 'c1', output: null })
  })
})
