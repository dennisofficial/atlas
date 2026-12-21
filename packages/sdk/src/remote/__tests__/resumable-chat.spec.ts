import { expect, test } from 'bun:test'
import { AbstractChat, type ChatState, type ChatStatus, type UIMessage } from 'ai'

import type { RemoteStoredEvent } from '../types'
import { ResumableChatTransport } from '../resumable-chat-transport'
import { eventSource } from '../source'
import { resumableUIMessageStreamResponse, resumePointOf } from '../../vercel/resume-stream'
import type { UiStreamOptions } from '../../vercel/ui-chunks'
import {
  assistant,
  call,
  chunk,
  framesOf,
  messagesOf,
  result,
  storedRow,
  turnEnd,
  user,
  type Frame,
} from '../../vercel/__tests__/resume-fixture'

class MemoryChatState<MESSAGE extends UIMessage> implements ChatState<MESSAGE> {
  status: ChatStatus = 'ready'
  error: Error | undefined
  messages: MESSAGE[]

  constructor(messages: MESSAGE[] = []) {
    this.messages = messages
  }

  pushMessage = (message: MESSAGE): void => {
    this.messages = [...this.messages, this.snapshot(message)]
  }

  popMessage = (): void => {
    this.messages = this.messages.slice(0, -1)
  }

  replaceMessage = (index: number, message: MESSAGE): void => {
    this.messages = this.messages.map((current, at) =>
      at === index ? this.snapshot(message) : current,
    )
  }

  snapshot = <T>(value: T): T => structuredClone(value)
}

class MemoryChat<MESSAGE extends UIMessage> extends AbstractChat<MESSAGE> {
  constructor(init: ConstructorParameters<typeof AbstractChat<MESSAGE>>[0]) {
    super(init)
  }
}

const chatRows: RemoteStoredEvent[] = [
  assistant(1, 'before'),
  call(2),
  user(3, 'steer now'),
  result(4),
  assistant(5, 'after steer'),
  turnEnd(6),
  call(7, 'write', 'c2', 'r2'),
  storedRow(8, { type: 'approval-requested', callId: 'c2', reason: 'approve?' }, 'r2'),
  turnEnd(9, 'paused', 'r2'),
  storedRow(10, { type: 'approval-answered', callId: 'c2', approved: true }, 'r2'),
  result(11, 'write', 'c2', 'r2'),
  assistant(12, 'after approval', 'r2'),
  turnEnd(13, 'completed', 'r2'),
  storedRow(17, { type: 'turn-started', turnId: 'turn3', cause: 'input' }),
  user(18, 'keep'),
  user(19, 'withhold'),
  assistant(20, 'next', 'r3'),
  turnEnd(21, 'completed', 'r3'),
  chunk(34, { type: 'text-start', id: 't1' }, 'r4'),
  chunk(35, { type: 'text-delta', id: 't1', text: 'held ' }, 'r4'),
  chunk(36, { type: 'text-delta', id: 't1', text: 'trailing' }, 'r4'),
  chunk(37, { type: 'text-end', id: 't1' }, 'r4'),
  assistant(38, 'held trailing', 'r4'),
  turnEnd(39, 'completed', 'r4'),
  assistant(40, 'unfinished', 'r5'),
]

const chatOptions = {
  includeReasoning: true,
  includeToolInputs: true,
  includeToolResults: true,
  includeUserMessages: (message: { id: string; text: string }) =>
    message.text === 'withhold'
      ? undefined
      : { type: 'data-user-message', data: message, id: message.id },
  redact: (value) => value,
} satisfies UiStreamOptions

const serverText = (options: UiStreamOptions): Promise<string> =>
  resumableUIMessageStreamResponse(eventSource({ stored: chatRows }), options).text()

const bytesBody = (bytes: Uint8Array): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes)
      controller.close()
    },
  })

const cutBody = (bytes: Uint8Array, cut: number): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.slice(0, cut))
    },
    pull(controller) {
      controller.error(new TypeError('network error'))
    },
  })

type Fake = { fetch: typeof fetch; requests: Request[] }

const fakeFetch = (body: (request: Request) => ReadableStream<Uint8Array>): Fake => {
  const requests: Request[] = []
  const handler = async (input: Request | string | URL, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request ? input : new Request(String(input), init)
    requests.push(request)
    return new Response(body(request), {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })
  }
  return { fetch: handler as typeof fetch, requests }
}

const chatOf = (args: {
  fake: Fake
  resumeFrom?: number | undefined
  messages?: UIMessage[] | undefined
}): { chat: MemoryChat<UIMessage>; transport: ResumableChatTransport } => {
  const transport = new ResumableChatTransport({
    api: 'https://atlas.test/api/chat',
    fetch: args.fake.fetch,
    ...(args.resumeFrom === undefined ? {} : { resumeFrom: args.resumeFrom }),
  })
  const state = new MemoryChatState<UIMessage>(args.messages ?? [])
  return { chat: new MemoryChat<UIMessage>({ transport, state }), transport }
}

const frameEnds = (text: string): number[] => {
  const ends: number[] = []
  let index = text.indexOf('\n\n')
  while (index >= 0) {
    ends.push(index + 2)
    index = text.indexOf('\n\n', index + 2)
  }
  return ends
}

const lastResumeOf = (frames: readonly Frame[]): number => frames.at(-1)?.id ?? 0

const baselineOf = async (bytes: Uint8Array): Promise<UIMessage[]> => {
  const fake = fakeFetch(() => bytesBody(bytes))
  const { chat } = chatOf({ fake })
  await chat.resumeStream()
  return chat.messages
}

test('a resume reads every message the server render returned', async () => {
  const bytes = new TextEncoder().encode(await serverText(chatOptions))
  const frames = await framesOf({ rows: chatRows, options: chatOptions })
  expect(await baselineOf(bytes)).toEqual(await messagesOf(frames))
  expect(lastResumeOf(frames)).toBeGreaterThan(0)
})

test('a reconnect at every frame cut rebuilds the chat through Last-Event-ID', async () => {
  const bytes = new TextEncoder().encode(await serverText(chatOptions))
  const expected = await baselineOf(bytes)
  const text = new TextDecoder().decode(bytes)
  const ends = frameEnds(text)
  const cuts = [...new Set([0, 1, 7, ...ends, ...ends.map((end) => Math.max(0, end - 1))])].filter(
    (cut) => cut < bytes.byteLength,
  )
  for (const cut of cuts) {
    let served = 0
    const fake = fakeFetch(() => {
      served += 1
      return served === 1 ? cutBody(bytes, cut) : bytesBody(bytes)
    })
    const { chat, transport } = chatOf({ fake })
    await chat.resumeStream()
    expect({ cut, status: chat.status }).toEqual({ cut, status: 'error' })
    const before = transport.resumeFrom
    await chat.resumeStream()
    expect(chat.status).toBe('ready')
    const last = fake.requests.at(-1)
    if (last === undefined) throw new Error('no reconnect request')
    expect({ cut, header: new Headers(last.headers).get('last-event-id') }).toEqual({
      cut,
      header: before === undefined ? null : String(before),
    })
    expect({ cut, messages: chat.messages }).toEqual({ cut, messages: expected })
  }
})

test('a reload seeds the server render and resumes from its last message', async () => {
  const bytes = new TextEncoder().encode(await serverText(chatOptions))
  const expected = await baselineOf(bytes)
  const point = await resumePointOf(eventSource({ stored: chatRows }), chatOptions)
  const fake = fakeFetch(() => bytesBody(bytes))
  const { chat } = chatOf({ fake, resumeFrom: point.resumeFrom, messages: point.messages })
  await chat.resumeStream()
  const request = fake.requests[0]
  if (request === undefined) throw new Error('no reconnect request')
  expect(new Headers(request.headers).get('last-event-id')).toBe(String(point.resumeFrom))
  expect(chat.messages).toEqual(expected)
})

test('a fresh send also reads the resume point of each frame', async () => {
  const bytes = new TextEncoder().encode(await serverText(chatOptions))
  const frames = await framesOf({ rows: chatRows, options: chatOptions })
  const fake = fakeFetch(() => bytesBody(bytes))
  const { chat, transport } = chatOf({ fake })
  await chat.sendMessage({ text: 'hello' })
  expect(chat.status).toBe('ready')
  expect(transport.resumeFrom).toBe(lastResumeOf(frames))
})
