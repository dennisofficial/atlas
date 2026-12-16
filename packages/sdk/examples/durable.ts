import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent, sqliteRuntime } from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { z } from 'zod'

const [command, argument] = process.argv.slice(2)
const baseURL = process.env.MODEL_BASE_URL
const modelId = process.env.MODEL_ID
if (!baseURL || !modelId) throw new Error('Set MODEL_BASE_URL and MODEL_ID')

const provider = createOpenAICompatible({
  name: 'review',
  baseURL,
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})
const postReview = tool({
  description: 'Print a review comment for the author.',
  inputSchema: z.object({ comment: z.string() }),
  needsApproval: true,
  execute: async ({ comment }) => {
    console.log('Review:', comment)
    return 'Printed the review.'
  },
})

const runtime = sqliteRuntime('./review.sqlite')
const agent = createAgent({
  runtime,
  threadId: process.env.THREAD_ID ?? 'review-1',
  model: provider.chatModel(modelId),
  tools: { postReview },
  maxSteps: 5,
  timeoutMs: 60_000,
  systemPrompt:
    'Call postReview once with your proposed fix. After the tool result, summarize the outcome.',
  output: z.object({ summary: z.string() }),
})

async function run() {
  if (command === 'enqueue' && argument) {
    console.log('Inbox ID:', await agent.enqueue(argument))
    return
  }
  if (command === 'status' || command === 'stop') {
    console.log(command === 'status' ? await agent.status() : await agent.stop())
    return
  }
  if (command === 'resume') return agent.resume()
  if ((command === 'approve' || command === 'deny') && argument) {
    return agent.respondToApproval({ callId: argument, approved: command === 'approve' })
  }
  throw new Error('Use enqueue "prompt", status, stop, resume, approve CALL_ID or deny CALL_ID')
}

try {
  const result = await run()
  if (result?.status === 'paused') {
    const call = [...(await agent.history())]
      .reverse()
      .find((row) => row.type === 'tool-called' && row.callId === result.callId)
    if (call?.type !== 'tool-called') throw new Error('Approval has no matching tool call')
    console.log('Paused:', result.callId, call.name, call.input)
  } else if (result?.status === 'failed') {
    throw new Error(result.message)
  } else if (result) {
    console.log(result.status, result.stopReason ?? '', result.output?.summary ?? '')
  }
} finally {
  await runtime.close()
}
