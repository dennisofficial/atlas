import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent, sqliteRuntime } from '@byatlas/agent-sdk'
import { sendAgentApproval, sendAgentInput, startAgentWorkflow } from '@byatlas/agent-sdk/workflow'
import { tool } from 'ai'
import { z } from 'zod'

const [command, argument] = process.argv.slice(2)
const baseURL = process.env.MODEL_BASE_URL
const modelId = process.env.MODEL_ID
if (!baseURL || !modelId) throw new Error('Set MODEL_BASE_URL and MODEL_ID')

const THREAD = process.env.THREAD_ID ?? 'review-1'
const provider = createOpenAICompatible({
  name: 'review',
  baseURL,
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})
const runtime = sqliteRuntime('./review.sqlite')

const postReview = tool({
  description: 'Post one review comment for the author.',
  inputSchema: z.object({ comment: z.string() }),
  needsApproval: true,
  execute: async ({ comment }) => `posted: ${comment}`,
})

export const buildAgent = async () => {
  'use step'
  return createAgent({
    runtime,
    threadId: THREAD,
    model: provider.chatModel(modelId),
    tools: { postReview },
    maxSteps: 5,
    systemPrompt: 'Call postReview once with your proposed comment, then summarize.',
  })
}

const start = async (input: string) =>
  startAgentWorkflow({ threadId: THREAD, createAgent: buildAgent, input, waitForInput: true })

const run = async () => {
  if (command === 'start' && argument) {
    console.log(await start(argument))
    return
  }
  if (command === 'approve' && argument) {
    await sendAgentApproval({ threadId: THREAD, callId: argument, approved: true })
    return
  }
  if (command === 'more' && argument) {
    await sendAgentInput({
      runtime,
      threadId: THREAD,
      input: argument,
      idempotencyKey: `${THREAD}:${argument.length}`,
    })
    return
  }
  throw new Error('Use start "prompt", approve CALL_ID or more "prompt"')
}

await run()
