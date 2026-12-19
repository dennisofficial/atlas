import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import {
  EFinishReason,
  ModelPort,
  type ChunkFilter,
  type ModelStepResult,
} from '@dltech/atlas-core'
import type { ToolSet } from 'ai'

import { createAgent, inMemoryStore, type Agent } from '../index'
import type { AgentEvent } from '../events'
import { redactSecrets } from '../redact'

export const SECRET = 'correct-horse-battery-staple-42'

export const pieces = [SECRET.slice(0, 11), SECRET.slice(11, 24), SECRET.slice(24)]

export const redact = redactSecrets({ values: [SECRET] })

export const dividedModelOf = (args: {
  pieces: readonly string[]
  onLast?: (() => void) | undefined
}): ModelPort =>
  new (class extends ModelPort {
    readonly identity = { id: 'divided', modelId: 'divided-1' }
    async step(step: { onChunk?: ChunkFilter | undefined }): Promise<ModelStepResult> {
      step.onChunk?.({ type: 'text-start', id: 't1' })
      for (const [index, piece] of args.pieces.entries()) {
        step.onChunk?.({ type: 'text-delta', id: 't1', text: piece })
        if (index === args.pieces.length - 1) args.onLast?.()
      }
      return {
        parts: [{ type: 'text', text: args.pieces.join('') }],
        toolCalls: [],
        finishReason: EFinishReason.Stop,
      }
    }
  })()

export const agentOf = (args: {
  steps?: readonly ScriptedModelStep[]
  tools?: ToolSet
  store?: ReturnType<typeof inMemoryStore>
  model?: ModelPort
}): Agent =>
  createAgent({
    model:
      args.model ?? new ScriptedModel([...(args.steps ?? [{ text: `The key is ${SECRET}.` }])]),
    analytics: false,
    ...(args.tools === undefined ? {} : { tools: args.tools }),
    ...(args.store === undefined ? {} : { store: args.store }),
    redact,
  })

export const step = { runId: 'run-1', step: 1, attempt: 0 }

export const inputDeltasOf = (bodies: readonly string[]): string => {
  const texts: string[] = []
  for (const body of bodies) {
    const batch = JSON.parse(body) as { events: { chunk?: { type: string; text?: string } }[] }
    for (const event of batch.events)
      if (event.chunk?.type === 'tool-input-delta' && event.chunk.text !== undefined)
        texts.push(event.chunk.text)
  }
  return texts.join('')
}

export const textDelta = (id: string, text: string): AgentEvent => ({
  type: 'chunk',
  key: step,
  chunk: { type: 'text-delta', id, text },
})

export const fetchRecorder = (bodies: string[]): typeof fetch =>
  Object.assign(
    async (_input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      bodies.push(String(init?.body))
      return new Response(null, { status: 204 })
    },
    { preconnect: (_url: string | URL): void => undefined },
  )
