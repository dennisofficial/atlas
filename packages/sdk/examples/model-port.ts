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
  readonly identity: ProviderIdentity = { id: 'echo', modelId: 'echo-1' }

  async step(_args: {
    assembled: Assembled
    tools: readonly ToolDeclaration[]
    signal: AbortSignal
  }): Promise<ModelStepResult> {
    return {
      parts: [{ type: 'text', text: 'echo' }],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
    }
  }
}

const agent = createAgent({ model: new EchoModel() })

console.log((await agent.send('Say something.')).status)
