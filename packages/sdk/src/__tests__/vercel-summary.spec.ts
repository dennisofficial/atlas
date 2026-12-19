import { describe, expect, test } from 'bun:test'

import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EFinishReason,
  toEventId,
  toRunId,
  toThreadId,
  type Event,
  type ModelUsage,
} from '@dltech/atlas-core'

import { createAgent } from '../index'
import type { AgentEvent } from '../events'
import { EAgentStatus, type AgentStatus } from '../lifecycle'
import type { Agent } from '../types'
import { asAiSdkAgent } from '../vercel'
import { runAtlasTurn } from '../vercel/turn'

const usage = (inputTokens: number, outputTokens: number): ModelUsage => ({
  inputTokens,
  outputTokens,
})

const answer = z.object({ answer: z.number() })

const lookupTool = (): ToolSet => ({
  lookup: tool({
    description: 'look up a number',
    inputSchema: z.object({ city: z.string() }),
    execute: async ({ city }) => ({ city, value: 18 }),
  }),
})

const idle = (): AgentStatus => ({ status: EAgentStatus.Idle, pendingInputs: 0 })

const said = (args: {
  runId: string
  seq: number
  finish?: EFinishReason
  usage?: ModelUsage
}): Event => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text: 'ok' }],
  ...(args.finish === undefined ? {} : { finish: args.finish }),
  ...(args.usage === undefined ? {} : { usage: args.usage }),
  id: toEventId(`e${args.seq}`),
  seq: args.seq,
  threadId: toThreadId('thread'),
  runId: toRunId(args.runId),
  depth: 0,
  at: new Date(0).toISOString(),
})

const stagedAgent = (args: {
  runId: string
  script: (emit: (event: AgentEvent) => void) => void
}): Agent => {
  const handlers = new Set<(event: AgentEvent) => void>()
  const emit = (event: AgentEvent): void => {
    for (const handler of handlers) handler(event)
  }
  const outcome = (): Awaited<ReturnType<Agent['send']>> => ({
    runId: toRunId(args.runId),
    status: ETurnStatus.Completed,
    text: undefined,
    spend: undefined,
  })
  return {
    send: async () => {
      args.script(emit)
      return outcome()
    },
    resume: async () => outcome(),
    enqueue: async () => 0,
    respondToApproval: async () => outcome(),
    interrupt: () => {},
    on: (_kind, listener) => {
      const handler = (event: AgentEvent): void => {
        if (event.type === _kind) (listener as (event: AgentEvent) => void)(event)
      }
      handlers.add(handler)
      return () => {
        handlers.delete(handler)
      }
    },
    events: async function* () {},
    history: async () => [],
    lastText: async () => undefined,
    status: async () => idle(),
    stop: async () => idle(),
    pause: async () => idle(),
  }
}

describe('how an Atlas turn is summarised for the AI SDK', () => {
  test('the thread history is read once, before the turn runs', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'lookup', input: { city: 'Paris' } }], usage: usage(20, 4) },
      {
        calls: [{ callId: 'c2', name: 'final_answer', input: { answer: 18 } }],
        usage: usage(30, 6),
      },
    ])
    const agent = createAgent({ model, tools: lookupTool(), output: answer, analytics: false })
    const readable = agent.history.bind(agent)
    let reads = 0
    agent.history = async () => {
      reads += 1
      return readable()
    }

    const generated = await asAiSdkAgent(agent).generate({ prompt: 'weather in Paris' })

    expect(reads).toBe(1)
    expect(generated.usage.inputTokens).toBe(50)
    expect(generated.usage.outputTokens).toBe(10)
  })

  test('cached input tokens are reported as theirs, never folded into the total', async () => {
    const model = new ScriptedModel([
      {
        text: 'a cached reply',
        usage: { inputTokens: 10, outputTokens: 2, cacheReadTokens: 6, cacheWriteTokens: 2 },
      },
    ])

    const settled = await runAtlasTurn({
      agent: createAgent({ model, analytics: false }),
      call: { kind: 'text', text: 'hi' },
      emit: () => {},
    })

    expect(settled.ok).toBe(true)
    expect(settled.usage.inputTokens).toEqual({
      total: 10,
      noCache: 2,
      cacheRead: 6,
      cacheWrite: 2,
    })
    expect(settled.usage.outputTokens).toEqual({ total: 2, text: 2, reasoning: undefined })
  })

  test('only the steps committed under the outcome run count', async () => {
    const agent = stagedAgent({
      runId: 'r1',
      script: (emit) => {
        const first = said({ runId: 'r1', seq: 1, usage: usage(10, 2) })
        emit({ type: 'event', event: first })
        emit({ type: 'event', event: first })
        emit({ type: 'event', event: said({ runId: 'r2', seq: 2, usage: usage(100, 20) }) })
        emit({ type: 'event', event: said({ runId: 'r1', seq: 3, finish: EFinishReason.Length }) })
      },
    })

    const settled = await runAtlasTurn({
      agent,
      call: { kind: 'text', text: 'go' },
      emit: () => {},
    })

    expect(settled.usage.inputTokens).toEqual({
      total: 10,
      noCache: 10,
      cacheRead: undefined,
      cacheWrite: undefined,
    })
    expect(settled.usage.outputTokens.total).toBe(2)
    expect(settled.ok && settled.finishReason.unified).toBe('length')
  })

  test('a run with no reported usage leaves it unknown', async () => {
    const agent = stagedAgent({
      runId: 'r1',
      script: (emit) => {
        emit({ type: 'event', event: said({ runId: 'r2', seq: 1, usage: usage(10, 2) }) })
      },
    })

    const settled = await runAtlasTurn({
      agent,
      call: { kind: 'text', text: 'go' },
      emit: () => {},
    })

    expect(settled.usage.inputTokens).toEqual({
      total: undefined,
      noCache: undefined,
      cacheRead: undefined,
      cacheWrite: undefined,
    })
    expect(settled.usage.outputTokens.total).toBeUndefined()
  })
})
