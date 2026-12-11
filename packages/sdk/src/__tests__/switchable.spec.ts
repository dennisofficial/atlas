import { describe, expect, test } from 'bun:test'

import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'
import { z } from 'zod'

import { EToolEffect, SchemaTool, TAKES_NO_PATHS, type ToolOutcome } from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../index'
import { SwitchableModelPort } from '../switchable-model'
import type { ModelAnswer } from '../types'

const emptySchema = z.object({}).strict()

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

const textModel = (text: string): MockLanguageModelV4 =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: streamOf([
        { type: 'stream-start', warnings: [] },
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: text },
        { type: 'text-end', id: 't' },
        { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
      ]),
    }),
  })

const toolCallModel = (name: string): MockLanguageModelV4 =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: streamOf([
        { type: 'stream-start', warnings: [] },
        { type: 'tool-call', toolCallId: 'c1', toolName: name, input: '{}' },
        { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage },
      ]),
    }),
  })

class SwapTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'swap'
  readonly description = 'swaps the model'
  readonly effect = EToolEffect.Read
  readonly inputSchema = emptySchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly swap: () => void) {
    super()
  }

  protected override async run(): Promise<ToolOutcome> {
    this.swap()
    return { ok: true, output: null, modelText: 'swapped' }
  }
}

describe('a model function', () => {
  test('switches between two AI SDK models between turns', async () => {
    const first = textModel('first reply')
    const second = textModel('second reply')
    let answer: ModelAnswer = first
    const agent = createAgent({ model: () => answer })

    const one = await agent.send('one')
    answer = second
    const two = await agent.send('two')

    expect(one.status).toBe(ETurnStatus.Completed)
    expect(two.status).toBe(ETurnStatus.Completed)
    expect(first.doStreamCalls.length).toBe(1)
    expect(second.doStreamCalls.length).toBe(1)
    expect(await agent.lastText()).toBe('second reply')
  })

  test('switches between two AI SDK models between two steps of one turn', async () => {
    const first = toolCallModel('swap')
    const second = textModel('after swap')
    let answer: ModelAnswer = first
    const agent = createAgent({
      model: () => answer,
      tools: [new SwapTool(() => (answer = second))],
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(first.doStreamCalls.length).toBe(1)
    expect(second.doStreamCalls.length).toBe(1)
    expect(await agent.lastText()).toBe('after swap')
  })
})

describe('port caching', () => {
  test('the same model object reuses its port', async () => {
    const model = textModel('reply')
    const switchable = new SwitchableModelPort(() => model)

    const one = await switchable.resolve()
    const two = await switchable.resolve()

    expect(one).toBe(two)
  })

  test('a ModelPort passes through as is', async () => {
    const port = new ScriptedModel([])
    const switchable = new SwitchableModelPort(() => port)

    expect(await switchable.resolve()).toBe(port)
    expect(switchable.identity).toEqual({ id: 'scripted', modelId: 'scripted-1' })
  })
})
