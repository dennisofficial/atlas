import { describe, expect, test } from 'bun:test'
import { readUIMessageStream, type UIMessage } from 'ai'

import { eventSource } from '../../remote/source'
import type { RemoteEvent, RemoteStoredEvent } from '../../remote/types'
import { liveCursorsOf, taggedChunks } from '../live-cursor'
import { sseCursorOf } from '../sse'
import { toUIMessageStream, uiMessageStreamResponse } from '../ui-stream'

type Frame = { id: number; data: Record<string, unknown> }

const envelopeOf = (seq: number, runId: string): Record<string, unknown> => ({
  type: 'assistant-said',
  id: `e${seq}`,
  seq,
  threadId: 't1',
  runId,
  depth: 0,
  at: '2026-12-20T00:00:00Z',
  epoch: 0,
  prevHash: 'h',
})

const assistant = (args: { seq: number; runId: string; text: string }): RemoteStoredEvent => ({
  cursor: args.seq,
  event: {
    ...envelopeOf(args.seq, args.runId),
    parts: [{ type: 'text', text: args.text }],
  } as unknown as RemoteEvent,
})

const tool = (seq: number, runId: string, callId: string): RemoteStoredEvent => ({
  cursor: seq,
  event: {
    ...envelopeOf(seq, runId),
    type: 'tool-called',
    callId,
    name: 'bash',
    input: { command: 'true' },
  } as unknown as RemoteEvent,
})

const user = (seq: number, text: string): RemoteStoredEvent => ({
  cursor: seq,
  event: {
    ...envelopeOf(seq, 'r1'),
    type: 'user-said',
    text,
    requestId: `req${seq}`,
  } as unknown as RemoteEvent,
})

const framesOf = (body: string): Frame[] =>
  body
    .split('\n\n')
    .filter((frame) => frame.includes('id: ') && !frame.includes('[DONE]'))
    .map((frame) => ({
      id: Number(/^id: (.+)$/m.exec(frame)?.[1]),
      data: JSON.parse(/^data: (.+)$/m.exec(frame)?.[1] ?? '{}') as Record<string, unknown>,
    }))

const bodyOf = async (rows: RemoteStoredEvent[], after = 0): Promise<Frame[]> => {
  let cursor = after
  return framesOf(
    await uiMessageStreamResponse(
      eventSource({
        after,
        stored: rows.filter((row) => row.cursor > after),
        onCursor: (value) => {
          cursor = value
        },
      }),
      { sseId: () => cursor, includeUserMessages: true, includeToolInputs: true },
    ).text(),
  )
}

const groupsOf = (frames: readonly Frame[]): Frame[][] => {
  const groups: Frame[][] = []
  for (const frame of frames) {
    const last = groups.at(-1)
    if (last === undefined || last[0]?.id !== frame.id) groups.push([frame])
    else last.push(frame)
  }
  return groups
}

type Part =
  | { type: 'text'; text: string }
  | { type: 'tool'; toolCallId: string }
  | { type: 'user'; id: string }
type BuiltMessage = { id: string | undefined; parts: Part[] }

const messagesOf = (frames: readonly Frame[]): BuiltMessage[] => {
  const messages: BuiltMessage[] = []
  let current: BuiltMessage | undefined
  const open = (): BuiltMessage => {
    current = { id: undefined, parts: [] }
    messages.push(current)
    return current
  }
  for (const frame of frames) {
    const data = frame.data
    const type = String(data['type'])
    if (type === 'start') {
      current = {
        id: typeof data['messageId'] === 'string' ? data['messageId'] : undefined,
        parts: [],
      }
      messages.push(current)
      continue
    }
    if (type === 'finish') {
      current = undefined
      continue
    }
    if (type === 'text-delta') {
      const message = current ?? open()
      const id = String(data['id'])
      const existing = message.parts.find(
        (part) => part.type === 'text' && 'id' in part && part.id === id,
      )
      if (existing !== undefined && existing.type === 'text') existing.text += String(data['delta'])
      else message.parts.push({ type: 'text', text: String(data['delta']) })
      continue
    }
    if (type === 'tool-input-available') {
      const message = current ?? open()
      message.parts.push({ type: 'tool', toolCallId: String(data['toolCallId']) })
      continue
    }
    if (type === 'data-user-message') {
      const message = current ?? open()
      message.parts.push({ type: 'user', id: String(data['id']) })
    }
  }
  return messages
}

const turns = (): RemoteStoredEvent[] => [
  assistant({ seq: 1, runId: 'r1', text: 'a1' }),
  tool(2, 'r1', 'c1'),
  assistant({ seq: 3, runId: 'r1', text: 'a2' }),
  user(4, 'follow a'),
  assistant({ seq: 5, runId: 'r2', text: 'b1' }),
  tool(6, 'r2', 'c2'),
  assistant({ seq: 7, runId: 'r2', text: 'b2' }),
  user(8, 'follow b'),
  assistant({ seq: 9, runId: 'r3', text: 'c1' }),
  tool(10, 'r3', 'c3'),
  assistant({ seq: 11, runId: 'r3', text: 'c2' }),
  user(12, 'follow c'),
]

const rebuiltAfter = (frames: readonly Frame[], resume: readonly Frame[]): Frame[] => {
  const groups = groupsOf(frames)
  if (groups.length === 0) return [...resume]
  return [...groups.slice(0, -1).flat(), ...resume]
}

describe('the SSE id is the resume point at the start of the message in flight', () => {
  test('every frame of one message carries the cursor of the row before it', async () => {
    const rows = [
      assistant({ seq: 7, runId: 'r1', text: 'before' }),
      tool(8, 'r1', 'c1'),
      assistant({ seq: 9, runId: 'r1', text: 'after' }),
    ]
    const frames = await bodyOf(rows)
    const textFrames = frames.filter((frame) => frame.data['type'] === 'text-delta')
    expect(textFrames.map((frame) => [frame.data['delta'], frame.id])).toEqual([
      ['before', 0],
      ['after', 0],
    ])
  })

  test('the next message starts at the cursor of the row before its marker', async () => {
    const rows = [
      assistant({ seq: 7, runId: 'r1', text: 'before' }),
      user(8, 'follow-up'),
      assistant({ seq: 9, runId: 'r2', text: 'after' }),
    ]
    const frames = await bodyOf(rows)
    const marker = frames.find((frame) => frame.data['type'] === 'data-user-message')
    if (marker === undefined) throw new Error('no user marker')
    expect(marker.id).toBe(7)
    const finish = frames.find((frame) => frame.data['type'] === 'finish')
    expect(finish?.id).toBe(0)
    const resumed = await bodyOf(rows, marker.id)
    expect(resumed.some((frame) => frame.data['type'] === 'data-user-message')).toBe(true)
  })

  test('a closing frame sent with the next message does not acknowledge that message', () => {
    const cursors = liveCursorsOf(0)
    taggedChunks({
      cursors,
      chunks: [
        { type: 'start', messageId: 'a' },
        { type: 'text-start', id: 't1' },
      ],
      cursor: 5,
      deferred: false,
    })
    const chunks = taggedChunks({
      cursors,
      chunks: [
        { type: 'text-end', id: 't1' },
        { type: 'start', messageId: 'b' },
        { type: 'text-start', id: 't2' },
      ],
      cursor: 7,
      deferred: false,
    })
    const start = chunks.find((chunk) => chunk.type === 'start')
    if (start === undefined) throw new Error('no start frame')
    expect(sseCursorOf(start)).toBe(5)
  })

  test('a reconnect after every frame rebuilds the uninterrupted message list', async () => {
    const rows = turns()
    const frames = await bodyOf(rows)
    const expected = messagesOf(frames)
    for (const [index, frame] of frames.entries()) {
      const received = frames.slice(0, index + 1)
      const resumed = await bodyOf(rows, frame.id)
      const rebuilt = messagesOf(rebuiltAfter(received, resumed))
      expect([index, rebuilt]).toEqual([index, expected])
    }
  })

  test('a reconnect mid-message duplicates only the dropped in-flight message', async () => {
    const rows = turns()
    const frames = await bodyOf(rows)
    const index = frames.findIndex((frame) => frame.data['type'] === 'text-delta')
    const frame = frames[index]
    if (frame === undefined) throw new Error('no frame')
    const resumed = await bodyOf(rows, frame.id)
    const text = (list: readonly Frame[]): string =>
      list
        .filter((item) => item.data['type'] === 'text-delta')
        .map((item) => String(item.data['delta']))
        .join('')
    expect(text(resumed)).toBe(text(frames))
  })
})

describe('stored rows keep the 0.27 block order', () => {
  test('text after an interleaved tool stays after the tool', async () => {
    const rows = [
      assistant({ seq: 7, runId: 'r1', text: 'before' }),
      tool(8, 'r1', 'c1'),
      assistant({ seq: 9, runId: 'r1', text: 'after' }),
    ]
    let message: UIMessage | undefined
    for await (const value of readUIMessageStream({
      stream: toUIMessageStream(eventSource({ stored: rows }), { includeToolInputs: true }),
    }))
      message = value
    expect(message?.parts.map((part) => (part.type === 'text' ? part.text : part.type))).toEqual([
      'before',
      'dynamic-tool',
      'after',
    ])
  })
})
