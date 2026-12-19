import { describe, expect, test } from 'bun:test'

import { ETurnStatus, type StepKey } from '@dltech/atlas-agent'
import {
  EFinishReason,
  ModelPort,
  toRunId,
  type ChunkFilter,
  type ModelStepResult,
} from '@dltech/atlas-core'
import { createMemoryState } from '@chat-adapter/state-memory'
import { Chat } from 'chat'

import { createAgent, type Agent } from '../index'
import { chatAgent } from '../chat'
import { fakeAdapter, messageOf } from '../chat/__tests__/fake-adapter'
import { EventHub, type AgentEvent } from '../events'
import { redactSecrets } from '../redact'
import { httpEventSink } from '../remote/sink'
import { asAiSdkAgent } from '../vercel'
import { toUIMessageStream } from '../vercel/ui-stream'

const SECRET = 'correct-horse-battery-staple-42'

const PIECES = [
  SECRET.slice(0, 11),
  SECRET.slice(11, 24),
  `${SECRET.slice(24)} opens the va`,
  'ult',
]

const EXPECTED = '[redacted] opens the vault'

const redact = redactSecrets({ values: [SECRET] })

const step: StepKey = { runId: toRunId('run-1'), step: 1, attempt: 0 }

const deltaOf = (text: string): AgentEvent => ({
  type: 'chunk',
  key: step,
  chunk: { type: 'text-delta', id: 't1', text },
})

const interrupted: AgentEvent = {
  type: 'turn-end',
  outcome: { status: ETurnStatus.Interrupted, runId: toRunId('run-1'), committed: true },
}

const dividedModelOf = (args: { pieces: readonly string[]; onLast: () => void }): ModelPort =>
  new (class extends ModelPort {
    readonly identity = { id: 'divided', modelId: 'divided-1' }
    async step(stepArgs: { onChunk?: ChunkFilter | undefined }): Promise<ModelStepResult> {
      stepArgs.onChunk?.({ type: 'text-start', id: 't1' })
      for (const [index, piece] of args.pieces.entries()) {
        stepArgs.onChunk?.({ type: 'text-delta', id: 't1', text: piece })
        if (index === args.pieces.length - 1) args.onLast()
      }
      return {
        parts: [{ type: 'text', text: args.pieces.join('') }],
        toolCalls: [],
        finishReason: EFinishReason.Stop,
      }
    }
  })()

const interruptedAgentOf = (): Agent => {
  let agent: Agent | undefined
  const model = dividedModelOf({ pieces: PIECES, onLast: () => agent?.interrupt() })
  agent = createAgent({ model, analytics: false, redact })
  return agent
}

const hubText = async (): Promise<string> => {
  const hub = new EventHub(undefined, redact)
  const texts: string[] = []
  const reading = (async () => {
    for await (const event of hub.events()) {
      if (event.type === 'chunk' && event.chunk.type === 'text-delta') texts.push(event.chunk.text)
      if (event.type === 'turn-end') return
    }
  })()
  for (const piece of PIECES) hub.emit(deltaOf(piece))
  hub.emit(interrupted)
  await reading
  return texts.join('')
}

const uiText = async (): Promise<string> => {
  const items = async function* (): AsyncGenerator<AgentEvent> {
    for (const piece of PIECES) yield deltaOf(piece)
    yield interrupted
  }
  const stream = toUIMessageStream(items(), { redact })
  const texts: string[] = []
  const reader = stream.getReader()
  for (;;) {
    const next = await reader.read()
    if (next.done === true) break
    if (next.value.type === 'text-delta') texts.push(next.value.delta)
  }
  return texts.join('')
}

const adapterText = async (): Promise<string> => {
  const adapter = asAiSdkAgent(interruptedAgentOf())
  const reply = await adapter.stream({ prompt: 'go' })
  const texts: string[] = []
  for await (const part of reply.fullStream) {
    if (part.type === 'text-delta') texts.push(part.text)
  }
  return texts.join('')
}

const sinkText = async (): Promise<string> => {
  const bodies: string[] = []
  const fakeFetch = Object.assign(
    async (_input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      bodies.push(String(init?.body))
      return new Response(null, { status: 204 })
    },
    { preconnect: (_url: string | URL): void => undefined },
  )
  const sink = httpEventSink({
    url: 'http://127.0.0.1:1/events',
    streamId: 'thread-1',
    retries: 0,
    intervalMs: 1,
    redact,
    fetch: fakeFetch,
  })
  for (const piece of PIECES) sink.push(deltaOf(piece))
  sink.push(interrupted)
  await sink.close()
  const texts: string[] = []
  for (const body of bodies) {
    const batch = JSON.parse(body) as {
      events: { chunk?: { type: string; text?: string } }[]
    }
    for (const event of batch.events)
      if (event.chunk?.type === 'text-delta' && event.chunk.text !== undefined)
        texts.push(event.chunk.text)
  }
  return texts.join('')
}

const chatText = async (): Promise<string[]> => {
  const fake = fakeAdapter()
  const state = createMemoryState()
  await state.connect()
  const bot = new Chat({
    userName: 'atlas',
    adapters: { fake: fake.adapter },
    state,
    streamingUpdateIntervalMs: 0,
    fallbackStreamingPlaceholderText: null,
    logger: 'silent',
  })
  chatAgent({ bot, redact, agent: () => interruptedAgentOf() })
  await bot.processMessage(
    fake.adapter,
    'fake:C1:t1',
    messageOf({ id: 'm1', threadId: 'fake:C1:t1', text: 'Show the key', isMention: true }),
  )
  return fake.recorded.map((row) => row.text).filter((text) => text !== '')
}

describe('one redacted interrupted turn across every surface', () => {
  test('never shows the secret and never loses or repeats text', async () => {
    const surfaces = {
      hub: await hubText(),
      ui: await uiText(),
      adapter: await adapterText(),
      sink: await sinkText(),
      chat: (await chatText()).at(-1) ?? '',
    }

    for (const [surface, text] of Object.entries(surfaces)) {
      expect({ surface, text: text.includes(SECRET) }).toEqual({ surface, text: false })
      expect({ surface, text }).toEqual({ surface, text: EXPECTED })
    }
  })
})
