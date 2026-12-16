import { describe, expect, test } from 'bun:test'

import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { createAgentUIStreamResponse } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'

import { EFinishReason, toCallId, toEventId, toRunId, toThreadId } from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'

import { createAgent } from '../index'
import type { AgentEvent } from '../events'
import { EAgentStatus, type AgentStatus } from '../lifecycle'
import type { Agent } from '../types'
import { asAiSdkAgent } from '../vercel'
import { runAtlasTurn } from '../vercel/turn'

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
}

const streamOf = (
  parts: readonly LanguageModelV4StreamPart[],
): ReadableStream<LanguageModelV4StreamPart> =>
  new ReadableStream<LanguageModelV4StreamPart>({
    start(controller) {
      for (const part of parts) controller.enqueue(part)
      controller.close()
    },
  })

const textModel = (deltas: readonly string[]): MockLanguageModelV4 =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: streamOf([
        { type: 'stream-start', warnings: [] },
        { type: 'text-start', id: 't' },
        ...deltas.map((delta) => ({ type: 'text-delta' as const, id: 't', delta })),
        { type: 'text-end', id: 't' },
        { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
      ]),
    }),
  })

const failingModel = (): MockLanguageModelV4 =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: streamOf([
        { type: 'stream-start', warnings: [] },
        { type: 'error', error: new Error('boom') },
      ]),
    }),
  })

type ScriptedOutcome =
  | { status: ETurnStatus.Completed }
  | { status: ETurnStatus.Paused; callId: string }
  | { status: ETurnStatus.Failed }

const idle = (): AgentStatus => ({ status: EAgentStatus.Idle, pendingInputs: 0 })

const scriptedAgent = (
  script: (emit: (event: AgentEvent) => void) => void,
  onInterrupt: () => void = () => {},
  outcome: ScriptedOutcome = { status: ETurnStatus.Completed },
): Agent => {
  const handlers = new Set<(event: AgentEvent) => void>()
  const result = (): Awaited<ReturnType<Agent['send']>> => {
    const base = { runId: toRunId('r1'), text: undefined, spend: undefined }
    if (outcome.status === ETurnStatus.Paused)
      return {
        ...base,
        status: ETurnStatus.Paused,
        callId: toCallId(outcome.callId),
        reason: 'needs approval',
      }
    if (outcome.status === ETurnStatus.Failed)
      return { ...base, status: ETurnStatus.Failed, message: 'boom', cause: new Error('boom') }
    return { ...base, status: ETurnStatus.Completed }
  }
  return {
    send: async () => {
      script((event) => {
        for (const handle of handlers) handle(event)
      })
      return result()
    },
    resume: async () => result(),
    enqueue: async () => 0,
    respondToApproval: async () => result(),
    interrupt: () => {
      onInterrupt()
    },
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

const key = { runId: toRunId('r1'), step: 0, attempt: 0 }

describe('an Atlas agent as an AI SDK agent', () => {
  test('streams live text deltas and the final text', async () => {
    const agent = createAgent({ model: textModel(['Hello, ', 'world']) })
    const sdk = asAiSdkAgent(agent, { id: 'demo' })

    const deltas: string[] = []
    const result = await sdk.stream({ prompt: 'hi' })
    for await (const part of result.fullStream) {
      if (part.type === 'text-delta') deltas.push(part.text)
    }

    expect(deltas.join('')).toBe('Hello, world')
    expect(await result.text).toBe('Hello, world')
    expect(sdk.id).toBe('demo')
    expect(sdk.version).toBe('agent-v1')
  })

  test('generate returns the assistant text', async () => {
    const agent = createAgent({ model: textModel(['one reply']) })
    const sdk = asAiSdkAgent(agent)

    const result = await sdk.generate({ prompt: 'hi' })

    expect(result.text).toBe('one reply')
    expect(result.finishReason).toBe('stop')
  })

  test('a UI stream response carries the reply', async () => {
    const agent = createAgent({ model: textModel(['ui reply']) })
    const sdk = asAiSdkAgent(agent)

    const response = await createAgentUIStreamResponse({
      agent: sdk,
      uiMessages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
    })

    expect(response.status).toBe(200)
    expect(await response.text()).toContain('ui reply')
  })

  test('a failing turn rejects the generate call', async () => {
    const agent = createAgent({ model: failingModel() })
    const sdk = asAiSdkAgent(agent)

    await expect(sdk.generate({ prompt: 'hi' })).rejects.toThrow()
  })

  test('maps a tool call and its result to provider-executed parts', async () => {
    const callId = toCallId('call-1')
    const key = { runId: toRunId('r1'), step: 0, attempt: 0 }
    const agent = scriptedAgent((emit) => {
      emit({ type: 'chunk', key, chunk: { type: 'tool-input-start', callId, name: 'echo' } })
      emit({ type: 'chunk', key, chunk: { type: 'tool-input-end', callId } })
      emit({
        type: 'chunk',
        key,
        chunk: { type: 'tool-call', callId, name: 'echo', input: { said: 'hi' } },
      })
      emit({
        type: 'event',
        event: {
          type: 'tool-result',
          callId,
          name: 'echo',
          output: { said: 'hi' },
          id: toEventId('e1'),
          seq: 1,
          threadId: toThreadId('thread'),
          runId: toRunId('r1'),
          depth: 0,
          at: new Date(0).toISOString(),
        },
      })
      emit({ type: 'chunk', key, chunk: { type: 'finish', reason: EFinishReason.Stop } })
    })

    const parts: LanguageModelV4StreamPart[] = []
    await runAtlasTurn({
      agent,
      call: { kind: 'text', text: 'go' },
      emit: (part) => parts.push(part),
    })

    const call = parts.find((part) => part.type === 'tool-call')
    expect(call).toMatchObject({
      type: 'tool-call',
      toolCallId: 'call-1',
      toolName: 'echo',
      providerExecuted: true,
      dynamic: true,
    })
    const start = parts.find((part) => part.type === 'tool-input-start')
    expect(start).toMatchObject({ providerExecuted: true, dynamic: true })
    const result = parts.find((part) => part.type === 'tool-result')
    expect(result).toMatchObject({ type: 'tool-result', toolCallId: 'call-1', toolName: 'echo' })
  })

  test('an abort signal interrupts the Atlas turn', async () => {
    const controller = new AbortController()
    let interrupted = false
    const agent = scriptedAgent(
      (emit) => {
        controller.abort()
        emit({
          type: 'chunk',
          key: { runId: toRunId('r1'), step: 0, attempt: 0 },
          chunk: { type: 'finish', reason: EFinishReason.Stop },
        })
      },
      () => {
        interrupted = true
      },
    )

    await runAtlasTurn({
      agent,
      call: { kind: 'text', text: 'go' },
      signal: controller.signal,
      emit: () => {},
    })

    expect(interrupted).toBe(true)
  })

  test('a failed turn reports one error even when a chunk already failed', async () => {
    const agent = scriptedAgent(
      (emit) => emit({ type: 'chunk', key, chunk: { type: 'error', message: 'boom' } }),
      () => {},
      { status: ETurnStatus.Failed },
    )

    const parts: LanguageModelV4StreamPart[] = []
    await runAtlasTurn({
      agent,
      call: { kind: 'text', text: 'hi' },
      emit: (part) => parts.push(part),
    })

    expect(parts.filter((part) => part.type === 'error')).toHaveLength(1)
  })
})
