import { describe, expect, test } from 'bun:test'

import { EToolEffect, SchemaTool, TAKES_NO_PATHS, type ToolOutcome } from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import { createAgent } from '../index'
import { SwitchableModelPort } from '../switchable-model'
import type { ModelAnswer } from '../types'

const emptySchema = z.object({}).strict()

const textOf = (request: { assembled: unknown } | undefined): string =>
  JSON.stringify(request?.assembled)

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
  test('switches the model between turns', async () => {
    const first = new ScriptedModel([{ text: 'first reply' }])
    const second = new ScriptedModel([{ text: 'second reply' }])
    let answer: ModelAnswer = first
    const agent = createAgent({ model: () => answer })

    const one = await agent.send('one')
    answer = second
    const two = await agent.send('two')

    expect(one.status).toBe(ETurnStatus.Completed)
    expect(two.status).toBe(ETurnStatus.Completed)
    expect(first.requests.length).toBe(1)
    expect(second.requests.length).toBe(1)
    expect(textOf(second.requests[0])).toContain('two')
    expect(await agent.lastText()).toBe('second reply')
  })

  test('switches the model between two steps of one turn', async () => {
    const first = new ScriptedModel([{ calls: [{ callId: 'c1', name: 'swap', input: {} }] }])
    const second = new ScriptedModel([{ text: 'after swap' }])
    let answer: ModelAnswer = first
    const agent = createAgent({
      model: () => answer,
      tools: [new SwapTool(() => (answer = second))],
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(first.requests.length).toBe(1)
    expect(second.requests.length).toBe(1)
    expect(textOf(second.requests[0])).toContain('go')
  })
})

describe('port caching', () => {
  test('an unchanged answer reuses the built port', async () => {
    const built: string[] = []
    const source = () => ({ name: 'anthropic/claude-sonnet-4-6' })
    const model = new SwitchableModelPort({
      source,
      build: (options) => {
        built.push(options.name)
        return new ScriptedModel([])
      },
    })

    await model.resolve()
    await model.resolve()

    expect(built).toEqual(['anthropic/claude-sonnet-4-6'])
  })

  test('a changed answer rebuilds the port', async () => {
    const built: string[] = []
    let name = 'anthropic/claude-sonnet-4-6'
    const model = new SwitchableModelPort({
      source: () => ({ name }),
      build: (options) => {
        built.push(options.name)
        return new ScriptedModel([])
      },
    })

    await model.resolve()
    name = 'openai/gpt-5'
    await model.resolve()

    expect(built).toEqual(['anthropic/claude-sonnet-4-6', 'openai/gpt-5'])
  })
})
