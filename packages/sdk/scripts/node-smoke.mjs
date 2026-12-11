import { EToolEffect, SchemaTool, TAKES_NO_PATHS, createAgent } from '@byatlas/agent-sdk'
import { z } from 'zod'

class PingTool extends SchemaTool {
  name = 'ping'
  description = 'reply with pong'
  effect = EToolEffect.Read
  inputSchema = z.object({}).strict()
  pathFields = TAKES_NO_PATHS

  async run() {
    return { ok: true, output: 'pong', modelText: 'pong' }
  }
}

const model = {
  identity: { id: 'smoke', modelId: 'smoke-1' },
  step: async () => ({
    parts: [{ type: 'text', text: 'hello from the sdk' }],
    toolCalls: [],
    finishReason: 'stop',
  }),
}

const agent = createAgent({ model, tools: [new PingTool()], analytics: false })
const outcome = await agent.send('hi')
console.log(outcome.status)
