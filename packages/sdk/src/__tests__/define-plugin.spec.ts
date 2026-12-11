import { describe, expect, test } from 'bun:test'

import {
  EStage,
  EToolEffect,
  PromptFragment,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import { createAgent, defineSdkPlugin } from '../index'

const emptySchema = z.object({}).strict()

class EchoTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'echo'
  readonly description = 'echo'
  readonly effect = EToolEffect.Read
  readonly inputSchema = emptySchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(_args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    return { ok: true, output: 'echoed', modelText: 'echoed' }
  }
}

class MarkerFragment extends PromptFragment {
  readonly id = 'marker'
  text(): string {
    return 'PROMPT_MARKER'
  }
}

const namesOf = (tools: readonly { name: string }[]): readonly string[] => tools.map((t) => t.name)

describe('defineSdkPlugin', () => {
  test('a plugin contributes a tool, a beforeTurn hook and a prompt fragment', async () => {
    let beforeTurnRan = 0
    const plugin = defineSdkPlugin({
      name: 'sdk-plugin',
      tools: () => [new EchoTool()],
      hooks: () => ({
        beforeTurn: [
          {
            name: 'marker',
            order: { stage: EStage.Observe, nudge: 0 },
            run: async () => {
              beforeTurnRan += 1
              return {}
            },
          },
        ],
      }),
      prompts: [new MarkerFragment()],
    })
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'echo', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, plugins: [plugin] })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(beforeTurnRan).toBe(1)
    expect(namesOf(model.requests[0]?.tools ?? [])).toContain('echo')
    expect(JSON.stringify(model.requests[0]?.assembled)).toContain('PROMPT_MARKER')
  })
})

describe('overrides', () => {
  test('onChunk passes through to the loop', async () => {
    const chunks: string[] = []
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'abc', streamMs: 5 }]),
      overrides: {
        onChunk: (chunk) => {
          chunks.push(chunk.type)
          return chunk
        },
      },
    })

    await agent.send('go')

    expect(chunks.length).toBeGreaterThan(0)
  })
})

describe('lastText', () => {
  test('reads the text of the last assistant message', async () => {
    const agent = createAgent({ model: new ScriptedModel([{ text: 'the answer' }]) })

    await agent.send('go')

    expect(await agent.lastText()).toBe('the answer')
  })
})
