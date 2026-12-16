import { strict as assert } from 'node:assert'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  createAgent,
  sqliteRuntime,
  asAiSdkAgent,
} from '@byatlas/agent-sdk'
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

const streamOf = (text) =>
  new ReadableStream({
    start(controller) {
      const parts = [
        { type: 'stream-start', warnings: [] },
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: text },
        { type: 'text-end', id: 't' },
        {
          type: 'finish',
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 1, text: 1, reasoning: 0 },
          },
        },
      ]
      for (const part of parts) controller.enqueue(part)
      controller.close()
    },
  })

const model = {
  specificationVersion: 'v4',
  provider: 'smoke',
  modelId: 'smoke-1',
  doStream: async () => ({ stream: streamOf('hello from the sdk') }),
}

const agent = createAgent({ model, tools: [new PingTool()], analytics: false })
const outcome = await agent.send('hi')
assert.equal(outcome.status, 'completed')
assert.equal((await asAiSdkAgent(agent).generate({ prompt: 'hi' })).text, 'hello from the sdk')
if (process.getBuiltinModule?.('node:sqlite')) {
  const runtime = sqliteRuntime(':memory:')
  try {
    const options = { runtime, model, threadId: 'packed-consumer', analytics: false }
    assert.equal((await runtime.status(options.threadId)).status, 'idle')
    await createAgent(options).enqueue('hi')
    assert.equal((await runtime.status(options.threadId)).status, 'recoverable')
    assert.equal((await createAgent(options).resume()).text, 'hello from the sdk')
    assert.equal((await createAgent(options).resume()).status, 'idle')
  } finally {
    await runtime.close()
  }
}
console.log(outcome.status)
