import { expect } from 'bun:test'
import { readUIMessageStream, type UIMessage, type UIMessageChunk } from 'ai'

import { eventSource } from '../../remote/source'
import type { RemoteEvent, RemoteStoredEvent } from '../../remote/types'
import { resumableUIMessageStreamResponse } from '../resume-stream'
import type { UiStreamOptions } from '../ui-chunks'

export type Frame = { id: number; chunk: UIMessageChunk }

export const storedRow = (
  seq: number,
  body: Record<string, unknown>,
  runId = 'r1',
): RemoteStoredEvent => ({
  cursor: seq,
  event: {
    id: `e${seq}`,
    seq,
    runId,
    threadId: 't1',
    depth: 0,
    epoch: 0,
    at: '2026-12-20T00:00:00Z',
    prevHash: 'h',
    ...body,
  } as unknown as RemoteEvent,
})

export const assistant = (seq: number, text: string, runId = 'r1'): RemoteStoredEvent =>
  storedRow(seq, { type: 'assistant-said', parts: [{ type: 'text', text }] }, runId)

export const user = (seq: number, text = 'follow-up'): RemoteStoredEvent =>
  storedRow(seq, { type: 'user-said', text, requestId: `req${seq}` })

export const call = (seq: number, name = 'bash', callId = 'c1', runId = 'r1'): RemoteStoredEvent =>
  storedRow(seq, { type: 'tool-called', name, callId, input: { command: 'true' } }, runId)

export const result = (
  seq: number,
  name = 'bash',
  callId = 'c1',
  runId = 'r1',
): RemoteStoredEvent => storedRow(seq, { type: 'tool-result', name, callId, output: 'ok' }, runId)

export const turnEnd = (seq: number, status = 'completed', runId = 'r1'): RemoteStoredEvent => ({
  cursor: seq,
  event: {
    type: 'turn-end',
    outcome: {
      status,
      runId,
      ...(status === 'failed' ? { message: 'provider failed', cause: null } : {}),
      ...(status === 'paused' ? { callId: 'c1', reason: 'approve?' } : {}),
    },
  } as unknown as RemoteEvent,
})

export const chunk = (
  cursor: number,
  value: Record<string, unknown>,
  runId = 'r1',
): RemoteStoredEvent => ({
  cursor,
  event: { type: 'chunk', key: { runId, step: 0, attempt: 0 }, chunk: value } as RemoteEvent,
})

const framesOfText = (body: string): Frame[] =>
  body.split('\n\n').flatMap((frame) => {
    if (frame.trim() === '' || frame.includes('[DONE]')) return []
    const id = /^id: (\d+)$/m.exec(frame)?.[1]
    const data = /^data: (.*)$/m.exec(frame)?.[1]
    if (id === undefined || data === undefined) return []
    return [{ id: Number(id), chunk: JSON.parse(data) as UIMessageChunk }]
  })

export const framesOf = async (args: {
  rows: readonly RemoteStoredEvent[]
  options?: UiStreamOptions
  resumeFrom?: number | undefined
  live?: ((after: number) => AsyncIterable<RemoteStoredEvent | RemoteEvent>) | undefined
}): Promise<Frame[]> => {
  const response = resumableUIMessageStreamResponse(
    eventSource({
      stored: args.rows,
      ...(args.live === undefined ? {} : { live: args.live }),
    }),
    {
      includeUserMessages: true,
      includeToolInputs: true,
      includeToolResults: true,
      ...args.options,
      ...(args.resumeFrom === undefined ? {} : { resumeFrom: args.resumeFrom }),
    },
  )
  return framesOfText(await response.text())
}

export const messagesOf = async (frames: readonly Frame[]): Promise<UIMessage[]> => {
  const messages: UIMessage[] = []
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const frame of frames) controller.enqueue(frame.chunk)
      controller.close()
    },
  })
  for await (const message of readUIMessageStream({ stream })) {
    if (messages.at(-1)?.id === message.id) messages[messages.length - 1] = message
    else messages.push(message)
  }
  return messages
}

export const expectRebuildAtEveryFrame = async (args: {
  rows: readonly RemoteStoredEvent[]
  options?: UiStreamOptions
  live?: ((after: number) => AsyncIterable<RemoteStoredEvent | RemoteEvent>) | undefined
}): Promise<Frame[]> => {
  const all = await framesOf(args)
  const expected = await messagesOf(all)
  for (const [index, frame] of all.entries()) {
    const prefix = await messagesOf(all.slice(0, index + 1))
    prefix.pop()
    const replay = await messagesOf(await framesOf({ ...args, resumeFrom: frame.id }))
    expect({ index, rebuilt: [...prefix, ...replay] }).toEqual({ index, rebuilt: expected })
  }
  return all
}

export const startPositionsOf = (frames: readonly Frame[]): Map<string, number> => {
  const positions = new Map<string, number>()
  for (const [index, frame] of frames.entries()) {
    if (frame.chunk.type !== 'start' || frame.chunk.messageId === undefined) continue
    if (!positions.has(frame.chunk.messageId)) positions.set(frame.chunk.messageId, index)
  }
  return positions
}
