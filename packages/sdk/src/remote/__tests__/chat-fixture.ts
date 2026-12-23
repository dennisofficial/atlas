import { AbstractChat, type ChatState, type ChatStatus, type UIMessage } from 'ai'

import { ResumableChatTransport } from '../resumable-chat-transport'
import { eventSource } from '../source'
import type { RemoteStoredEvent } from '../types'
import { resumableUIMessageStreamResponse, resumeFromOf } from '../../vercel/resume-stream'
import type { UiStreamOptions } from '../../vercel/ui-chunks'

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

export class MemoryChat<MESSAGE extends UIMessage> extends AbstractChat<MESSAGE> {
  constructor(init: ConstructorParameters<typeof AbstractChat<MESSAGE>>[0]) {
    super(init)
  }
}

export const serverBytes = async (args: {
  rows: readonly RemoteStoredEvent[]
  options: UiStreamOptions
  resumeFrom?: string | undefined
}): Promise<Uint8Array> =>
  new Uint8Array(
    await resumableUIMessageStreamResponse(eventSource({ stored: args.rows }), {
      ...args.options,
      resumeFrom: args.resumeFrom,
    }).arrayBuffer(),
  )

export const bytesBody = (bytes: Uint8Array): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes)
      controller.close()
    },
  })

export const cutBody = (bytes: Uint8Array, cut: number): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.slice(0, cut))
    },
    pull(controller) {
      controller.error(new TypeError('network error'))
    },
  })

export type Fake = { fetch: typeof fetch; requests: Request[] }

export const fakeFetch = (
  body: (request: Request) => Promise<ReadableStream<Uint8Array>>,
): Fake => {
  const requests: Request[] = []
  const handler = async (input: Request | string | URL, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request ? input : new Request(String(input), init)
    requests.push(request)
    return new Response(await body(request), {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })
  }
  return { fetch: handler as typeof fetch, requests }
}

export const storeServer = (args: {
  rows: () => readonly RemoteStoredEvent[]
  options: UiStreamOptions
  cuts?: readonly number[] | undefined
}): Fake => {
  let served = 0
  return fakeFetch(async (request) => {
    const bytes = await serverBytes({
      rows: args.rows(),
      options: args.options,
      resumeFrom: resumeFromOf(request),
    })
    const cut = args.cuts?.[served]
    served += 1
    return cut === undefined ? bytesBody(bytes) : cutBody(bytes, cut)
  })
}

export const chatOf = (args: {
  fake: Fake
  resumeFrom?: string | undefined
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

export const frameEnds = (bytes: Uint8Array): number[] => {
  const text = new TextDecoder().decode(bytes)
  const ends: number[] = []
  let index = text.indexOf('\n\n')
  while (index >= 0) {
    ends.push(index + 2)
    index = text.indexOf('\n\n', index + 2)
  }
  return ends
}

export const baselineOf = async (args: {
  rows: readonly RemoteStoredEvent[]
  options: UiStreamOptions
}): Promise<UIMessage[]> => {
  const { chat } = chatOf({ fake: storeServer({ rows: () => args.rows, options: args.options }) })
  await chat.resumeStream()
  return chat.messages
}
