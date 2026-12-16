import {
  EFinishReason,
  ModelPort,
  createAgent,
  type Assembled,
  type ModelStepResult,
  type ProviderIdentity,
  type ToolDeclaration,
} from '@byatlas/agent-sdk'

class EchoModel extends ModelPort {
  override readonly identity: ProviderIdentity = { id: 'echo', modelId: 'echo-1' }

  override traits() {
    return { contextWindow: 200_000, cost: { inputPerMillion: 3, outputPerMillion: 15 } }
  }

  async step(_args: {
    assembled: Assembled
    tools: readonly ToolDeclaration[]
    signal: AbortSignal
  }): Promise<ModelStepResult> {
    return {
      parts: [{ type: 'text', text: 'echo' }],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
      usage: { inputTokens: 12, outputTokens: 3 },
    }
  }
}

const agent = createAgent({ model: new EchoModel() })

const outcome = await agent.send('Say something.')

console.log(outcome.status, outcome.text, outcome.spend?.costUsd)
