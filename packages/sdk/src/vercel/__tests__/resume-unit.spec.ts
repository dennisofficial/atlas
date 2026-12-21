import { describe, expect, test } from 'bun:test'
import type { UIMessageChunk } from 'ai'

import { SdkInputError } from '../../errors'
import { advanceMessageIdentity, startOfStream } from '../../message-identity'
import { eventSource } from '../../remote/source'
import {
  resumeFromOf,
  resumableUIMessageStream,
  resumableUIMessageStreamResponse,
  resumePointOf,
} from '../resume-stream'
import { assistant, framesOf, messagesOf, turnEnd, user } from './resume-fixture'

const advance = (chunks: readonly UIMessageChunk[]): number[] => {
  let identity = startOfStream()
  return chunks.map((chunk, position) => {
    identity = advanceMessageIdentity({ identity, chunk, position })
    return identity.resumeFrom
  })
}

describe('message identity', () => {
  test('a start that names the opening message begins at zero', () => {
    expect(
      advance([
        { type: 'start', messageId: 'r1' },
        { type: 'text-start', id: 't1' },
      ]),
    ).toEqual([0, 0])
  })

  test('a start with a different id opens a new segment at its own position', () => {
    expect(
      advance([
        { type: 'start', messageId: 'r1' },
        { type: 'text-start', id: 't1' },
        { type: 'start', messageId: 'r2' },
        { type: 'text-start', id: 't2' },
      ]),
    ).toEqual([0, 0, 2, 2])
  })

  test('a repeated id and a start without an id stay in the current message', () => {
    expect(
      advance([
        { type: 'start', messageId: 'r1' },
        { type: 'text-start', id: 't1' },
        { type: 'finish' },
        { type: 'start', messageId: 'r1' },
        { type: 'start' },
      ]),
    ).toEqual([0, 0, 0, 0, 0])
  })

  test('chunks before the first start belong to the opening message', () => {
    expect(
      advance([
        { type: 'text-start', id: 't1' },
        { type: 'start', messageId: 'r1' },
      ]),
    ).toEqual([0, 1])
  })
})

describe('resumeFromOf', () => {
  const request = (url: string, headers: Record<string, string> = {}): Request =>
    new Request(url, { headers })

  test('reads the Last-Event-ID header first', () => {
    expect(
      resumeFromOf(request('https://x.test/stream?resumeFrom=4', { 'Last-Event-ID': '9' })),
    ).toBe(9)
  })

  test('falls back to the resumeFrom query parameter', () => {
    expect(resumeFromOf(request('https://x.test/stream?resumeFrom=7'))).toBe(7)
    expect(resumeFromOf(request('https://x.test/stream?resumeFrom=0'))).toBe(0)
  })

  test('a missing or malformed value replays everything', () => {
    for (const url of [
      'https://x.test/stream',
      'https://x.test/stream?resumeFrom=',
      'https://x.test/stream?resumeFrom=abc',
      'https://x.test/stream?resumeFrom=-3',
      'https://x.test/stream?resumeFrom=1.5',
    ])
      expect(resumeFromOf(request(url))).toBe(0)
    expect(resumeFromOf(request('https://x.test/stream', { 'Last-Event-ID': 'nope' }))).toBe(0)
  })
})

describe('resumableUIMessageStream', () => {
  test('refuses a negative or non-integer resumeFrom', () => {
    for (const resumeFrom of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => resumableUIMessageStream(eventSource({ stored: [] }), { resumeFrom })).toThrow(
        SdkInputError,
      )
  })

  test('refuses an array of thread rows, whose projection is not prefix-stable', () => {
    const rows = Object.assign([], {
      [Symbol.asyncIterator]: eventSource({ stored: [] })[Symbol.asyncIterator],
    })
    expect(() => resumableUIMessageStream(rows)).toThrow(SdkInputError)
  })

  test('sends only the frames at or after the resume point, each with its message start', async () => {
    const rows = [assistant(1, 'one'), assistant(2, 'two', 'r2')]
    const all = await framesOf({ rows })
    const index = all.findIndex(
      (frame) => frame.chunk.type === 'start' && frame.chunk.messageId === 'r2',
    )
    const checkpoint = all[index]
    if (checkpoint === undefined) throw new Error('no second message')
    expect(await framesOf({ rows, resumeFrom: checkpoint.id })).toEqual(all.slice(index))
  })

  test('answers with the UI message stream headers and a final DONE', async () => {
    const response = resumableUIMessageStreamResponse(eventSource({ stored: [] }))
    expect(response.headers.get('x-vercel-ai-ui-message-stream')).toBe('v1')
    expect(response.headers.get('content-type')).toBe('text/event-stream')
    expect(await response.text()).toBe('data: [DONE]\n\n')
  })
})

describe('resumePointOf', () => {
  test('returns the messages and the start of the last one', async () => {
    const rows = [assistant(1, 'one'), user(2), assistant(3, 'two', 'r2')]
    const options = { includeUserMessages: true }
    const frames = await framesOf({ rows, options })
    const point = await resumePointOf(eventSource({ stored: rows }), options)
    const lastStart = frames.findIndex(
      (frame) => frame.chunk.type === 'start' && frame.chunk.messageId === 'r2',
    )
    expect(point.resumeFrom).toBe(lastStart)
    expect(point.messages).toEqual(await messagesOf(frames))
  })

  test('returns no messages and zero for a log that draws nothing', async () => {
    expect(await resumePointOf(eventSource({ stored: [] }))).toEqual({
      messages: [],
      resumeFrom: 0,
    })
  })

  test('draws nothing for a user message that waits for its first reply', async () => {
    expect(
      await resumePointOf(eventSource({ stored: [user(1)] }), { includeUserMessages: true }),
    ).toEqual({ messages: [], resumeFrom: 0 })
  })

  test('opens a message with a fixed id when the log draws a part before any start', async () => {
    const frames = await framesOf({
      rows: [user(1), turnEnd(2)],
      options: { includeUserMessages: true },
    })
    expect(frames[0]?.chunk).toEqual({ type: 'start', messageId: 'atlas-stream-start' })
    expect(frames[1]?.chunk.type).toBe('data-user-message')
  })
})

test('cancelling the response ends the live source', async () => {
  let release = (): void => {}
  const ended = new Promise<void>((resolve) => {
    release = resolve
  })
  let stop = (): void => {}
  const stopped = new Promise<void>((resolve) => {
    stop = resolve
  })
  let yielded = false
  const events = {
    [Symbol.asyncIterator]: () => ({
      next: async () => {
        if (yielded) {
          await stopped
          return { done: true as const, value: undefined }
        }
        yielded = true
        return {
          done: false as const,
          value: { type: 'assistant-said', parts: [{ type: 'text', text: 'a' }] },
        }
      },
      return: async () => {
        release()
        stop()
        return { done: true as const, value: undefined }
      },
    }),
  }
  const body = resumableUIMessageStreamResponse(events).body
  if (body === null) throw new Error('no body')
  await body.cancel()
  await ended
})
