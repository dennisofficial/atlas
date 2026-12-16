import { describe, expect, test } from 'bun:test'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { asAiSdkAgent, createAgent } from '../index'

const streamedReply = (reportUsage: boolean) => {
  const frames: object[] = [
    { choices: [{ index: 0, delta: { role: 'assistant', content: 'Hello' } }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
  ]
  if (reportUsage) {
    frames.push({
      choices: [],
      usage: { prompt_tokens: 11, completion_tokens: 5, total_tokens: 16 },
    })
  }
  const body = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')
  return new Response(`${body}data: [DONE]\n\n`, {
    headers: { 'content-type': 'text/event-stream' },
  })
}

const run = async (options: { includeUsage?: boolean; alwaysReport?: boolean }) => {
  let requested: { include_usage?: boolean } | undefined
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const body = (await request.json()) as { stream_options?: { include_usage?: boolean } }
      requested = body.stream_options
      return streamedReply(options.alwaysReport === true || requested?.include_usage === true)
    },
  })
  try {
    const provider = createOpenAICompatible({
      name: 'local',
      baseURL: `http://127.0.0.1:${server.port}/v1`,
      ...(options.includeUsage && { includeUsage: true }),
    })
    const agent = createAgent({ model: provider.chatModel('qwen3'), analytics: false })
    const result = await asAiSdkAgent(agent).generate({ prompt: 'Hello' })
    return { requested, spend: result.atlasResult.spend, usage: result.totalUsage }
  } finally {
    server.stop(true)
  }
}

describe('OpenAI-compatible streaming usage', () => {
  test('the provider option requests usage for both Atlas and the AI SDK adapter', async () => {
    const { requested, spend, usage } = await run({ includeUsage: true })
    expect(requested).toEqual({ include_usage: true })
    expect(spend).toMatchObject({ inputTokens: 11, outputTokens: 5 })
    expect(usage.totalTokens).toBe(16)
  })

  test('unreported usage stays unknown without the option', async () => {
    const { requested, spend, usage } = await run({})
    expect(requested).toBeUndefined()
    expect(spend).not.toHaveProperty('inputTokens')
    expect(spend).not.toHaveProperty('outputTokens')
    expect(usage.totalTokens).toBeUndefined()
  })

  test('counts usage sent without asking', async () => {
    const { spend, usage } = await run({ alwaysReport: true })
    expect(spend).toMatchObject({ inputTokens: 11, outputTokens: 5 })
    expect(usage.totalTokens).toBe(16)
  })
})
