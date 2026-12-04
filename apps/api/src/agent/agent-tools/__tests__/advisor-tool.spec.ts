import type {
  Assembled,
  ModelCost,
  ModelPort,
  ModelRef,
  ModelStepResult,
  ModelUsage,
  ProviderIdentity,
  ThreadRequest,
  ThreadRequestPort,
} from '@dltech/atlas-core'
import { EFinishReason, EToolChoice, EToolEffect, toEventId, toThreadId } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { AdvisorTool } from '../advisor-tool'

const threadId = toThreadId('thread-1')

const mainIdentity: ProviderIdentity = { id: 'anthropic', modelId: 'claude-opus-5-5' }
const advisorIdentity: ProviderIdentity = { id: 'anthropic', modelId: 'claude-fable-5' }
const mainRef: ModelRef = { providerId: 'anthropic', modelId: 'claude-opus-5-5' }
const advisorRef: ModelRef = { providerId: 'anthropic', modelId: 'claude-fable-5' }

const assembled: Assembled = {
  system: [{ text: 'the system prompt' }],
  messages: [
    {
      message: { role: 'user', content: [{ type: 'text', text: 'do the work' }] },
      origin: { eventId: toEventId('e1'), seq: 1 },
    },
    {
      message: {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'signed thoughts' },
          { type: 'text', text: 'asking the advisor' },
          { type: 'tool-call', toolCallId: 'c1', toolName: 'advisor', input: {} },
        ],
      },
      origin: { eventId: toEventId('e2'), seq: 2 },
    },
  ],
}

const request: ThreadRequest = {
  assembled,
  tools: [
    {
      name: 'bash',
      description: 'run a command',
      effect: EToolEffect.Write,
      inputSchema: z.unknown(),
    },
  ],
}

const threadRequestOf =
  (source: Assembled): ThreadRequestPort =>
  async (args) => ({
    assembled: args.beforeAnnotators?.(source) ?? source,
    tools: request.tools,
  })

const usage: ModelUsage = {
  inputTokens: 120,
  outputTokens: 30,
  cacheReadTokens: 100,
  cacheWriteTokens: 20,
}

const portOf = (args: {
  identity: ProviderIdentity
  answer?: string
  seen?: Parameters<ModelPort['step']>[0][]
  cost?: ModelCost
  usage?: ModelUsage | null
}): ModelPort => ({
  identity: args.identity,
  ...(args.cost === undefined ? {} : { traits: () => ({ cost: args.cost }) }),
  step: async (stepArgs): Promise<ModelStepResult> => {
    args.seen?.push(stepArgs)
    const answer = args.answer ?? 'this approach misses the evidence'
    stepArgs.onChunk?.({ type: 'text-delta', id: 't1', text: answer })
    const reported = args.usage === undefined ? usage : args.usage
    return {
      parts: answer === '' ? [] : [{ type: 'text', text: answer }],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
      ...(reported === null ? {} : { usage: reported }),
    }
  },
})

const invoke = async (args: {
  main: ModelPort
  advisor: ModelPort
  ref?: ModelRef
  unavailable?: ModelRef
  timeoutMs?: number
  signal?: AbortSignal
  threadRequest?: ThreadRequestPort
  chunks?: string[]
}) => {
  const tool = new AdvisorTool({
    models: {
      main: () => args.main,
      advisor: () => ({
        port: args.advisor,
        ref: args.ref ?? advisorRef,
        ...(args.unavailable === undefined ? {} : { unavailable: args.unavailable }),
      }),
    },
    ...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
  })
  return await tool.invoke({
    input: { question: 'is this right?' },
    signal: args.signal ?? new AbortController().signal,
    idempotencyKey: 'run:call',
    projectDirectory: '/workspace',
    threadId,
    ...(args.chunks === undefined
      ? {}
      : {
          onOutput: (chunk: { stream: 'stdout' | 'stderr'; text: string }) => {
            args.chunks?.push(chunk.text)
          },
        }),
    threadRequest: args.threadRequest ?? threadRequestOf(assembled),
  })
}

describe('AdvisorTool', () => {
  it('asks the advisor model for one step with no tool choice and the same tools', async () => {
    const seen: Parameters<ModelPort['step']>[0][] = []
    const outcome = await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: portOf({ identity: advisorIdentity, seen }),
    })

    expect(outcome).toMatchObject({ ok: true, modelText: 'this approach misses the evidence' })
    expect(seen).toHaveLength(1)
    expect(seen[0]?.toolChoice).toBe(EToolChoice.None)
    expect(seen[0]?.tools).toBe(request.tools)
  })

  it('drops reasoning when the advisor is a different model', async () => {
    const seen: Parameters<ModelPort['step']>[0][] = []
    await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: portOf({ identity: advisorIdentity, seen }),
    })

    const messages = seen[0]?.assembled.messages ?? []
    expect(JSON.stringify(messages)).not.toContain('signed thoughts')
    expect(JSON.stringify(messages)).not.toContain('c1')
    expect(JSON.stringify(messages.at(-1))).toContain('is this right?')
  })

  it('keeps reasoning when the advisor is the main model', async () => {
    const seen: Parameters<ModelPort['step']>[0][] = []
    await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: portOf({ identity: mainIdentity, seen }),
    })

    expect(JSON.stringify(seen[0]?.assembled.messages)).toContain('signed thoughts')
  })

  it('carries the usage in its output and its span detail', async () => {
    const outcome = await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: portOf({ identity: advisorIdentity }),
    })

    expect(outcome).toMatchObject({ ok: true, output: { advice: expect.any(String), usage } })
    expect(outcome.ok && outcome.spanDetail).toMatchObject({ 'advisor.inputTokens': 120 })
  })

  it('reports the spend reading of the model that answered, priced at its rate', async () => {
    const outcome = await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: portOf({
        identity: advisorIdentity,
        cost: {
          inputPerMillion: 1_000,
          outputPerMillion: 2_000,
          cacheReadPerMillion: 100,
          cacheWritePerMillion: 1_250,
        },
      }),
    })

    expect(outcome.ok && outcome.usage).toMatchObject({
      inputTokens: 120,
      outputTokens: 30,
      cacheReadTokens: 100,
      cacheWriteTokens: 20,
      providerId: 'anthropic',
      modelId: 'claude-fable-5',
    })
    expect(outcome.ok && outcome.usage?.costUsd).toBeCloseTo(0.095)
  })

  it('reports the spend reading of the model that answered after a fallback', async () => {
    const outcome = await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: portOf({ identity: mainIdentity }),
      ref: mainRef,
      unavailable: advisorRef,
    })

    expect(outcome.ok && outcome.usage).toMatchObject({
      providerId: 'anthropic',
      modelId: 'claude-opus-5-5',
    })
  })

  it('reports no spend reading when the provider reported no usage', async () => {
    const outcome = await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: portOf({ identity: advisorIdentity, usage: null }),
    })

    expect(outcome).not.toHaveProperty('usage')
  })

  it('streams the advice as tool output', async () => {
    const chunks: string[] = []
    await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: portOf({ identity: advisorIdentity }),
      chunks,
    })

    expect(chunks).toEqual(['this approach misses the evidence'])
  })

  it('fails with a carry-on message when the advisor answers nothing', async () => {
    const outcome = await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: portOf({ identity: advisorIdentity, answer: '' }),
    })

    expect(outcome).toMatchObject({ ok: false })
    expect(outcome.ok ? '' : outcome.reason).toContain('did not answer')
  })

  it('fails instead of returning partial advice when the turn stops mid-answer', async () => {
    const abort = new AbortController()
    const partial: ModelPort = {
      identity: advisorIdentity,
      step: async (stepArgs) => {
        stepArgs.onChunk?.({ type: 'text-delta', id: 't1', text: 'half an answer' })
        abort.abort()
        return {
          parts: [{ type: 'text', text: 'half an answer' }],
          toolCalls: [],
          finishReason: EFinishReason.Stop,
          usage,
        }
      },
    }

    const outcome = await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: partial,
      signal: abort.signal,
    })

    expect(outcome).toMatchObject({ ok: false, spanDetail: { 'advisor.outcome': 'aborted' } })
    expect(outcome).toMatchObject({ usage: { inputTokens: 120, outputTokens: 30 } })
    const reason = outcome.ok ? '' : outcome.reason
    expect(reason).toContain('the turn stopped')
    expect(reason).toContain('Carry on without it')
    expect(reason).not.toContain('half an answer')
  })

  it('fails with a timeout instead of partial advice when the advisor answers late', async () => {
    const late: ModelPort = {
      identity: advisorIdentity,
      step: async (stepArgs) => {
        stepArgs.onChunk?.({ type: 'text-delta', id: 't1', text: 'half an answer' })
        await new Promise<void>((resolve) => {
          if (stepArgs.signal.aborted) return resolve()
          stepArgs.signal.addEventListener('abort', () => resolve(), { once: true })
        })
        return {
          parts: [{ type: 'text', text: 'half an answer' }],
          toolCalls: [],
          finishReason: EFinishReason.Stop,
          usage,
        }
      },
    }

    const outcome = await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: late,
      timeoutMs: 20,
    })

    expect(outcome).toMatchObject({ ok: false, spanDetail: { 'advisor.outcome': 'timeout' } })
    const reason = outcome.ok ? '' : outcome.reason
    expect(reason).toContain('timed out')
    expect(reason).toContain('Carry on without it')
    expect(reason).not.toContain('half an answer')
  })

  it('names the unavailable advisor model and the model that answered instead', async () => {
    const seen: Parameters<ModelPort['step']>[0][] = []
    const outcome = await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: portOf({ identity: mainIdentity, seen }),
      ref: mainRef,
      unavailable: advisorRef,
    })

    expect(seen).toHaveLength(1)
    expect(outcome).toMatchObject({
      ok: true,
      output: { model: mainRef.modelId, warning: expect.any(String) },
    })
    const text = outcome.ok ? outcome.modelText : ''
    expect(text).toContain(
      'Advisor model Claude Fable 5 is unavailable; answered by Claude Opus 5.5',
    )
    expect(text).toContain('this approach misses the evidence')
  })

  it('fails with a carry-on message when the advisor throws', async () => {
    const broken: ModelPort = {
      identity: advisorIdentity,
      step: async () => {
        throw new Error('the provider refused the request')
      },
    }

    const outcome = await invoke({
      main: portOf({ identity: mainIdentity }),
      advisor: broken,
    })

    expect(outcome).toMatchObject({ ok: false })
    const reason = outcome.ok ? '' : outcome.reason
    expect(reason).toContain('the provider refused the request')
    expect(reason).toContain('Carry on without it')
  })
})
