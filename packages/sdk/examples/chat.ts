import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createMemoryState } from '@chat-adapter/state-memory'
import { createSlackAdapter } from '@chat-adapter/slack'
import { createAgent, fileStore, redactSecrets } from '@byatlas/agent-sdk'
import { chatAgent } from '@byatlas/agent-sdk/chat'
import { tool } from 'ai'
import { Chat } from 'chat'
import { z } from 'zod'

const provider = createOpenAICompatible({
  name: 'chat',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')

const SYSTEM_PROMPT = [
  'You are the on-call assistant for the platform team.',
  'Answer in at most three sentences, in plain text that reads well in a chat window.',
  'Use deployStatus when someone asks how a service is doing.',
].join('\n')

const store = fileStore('.atlas-chat')

const bot = new Chat({
  userName: 'atlas',
  adapters: { slack: createSlackAdapter() },
  state: createMemoryState(),
})

chatAgent({
  bot,
  redact: redactSecrets({
    values: [process.env.SLACK_BOT_TOKEN ?? '', process.env.MODEL_API_KEY ?? ''],
  }),
  authorizeApproval: ({ user, approval }) =>
    user.userId === process.env.ONCALL_OWNER_ID || approval.toolName !== 'rollback',
  maxAgents: 200,
  agent: ({ threadId }) =>
    createAgent({
      model,
      threadId,
      store,
      analytics: false,
      systemPrompt: SYSTEM_PROMPT,
      tools: {
        deployStatus: tool({
          description: 'Read the deploy status of one service.',
          inputSchema: z.object({ service: z.string() }),
          execute: async ({ service }) => `${service}: healthy, version 3.4.0`,
        }),
        rollback: tool({
          description: 'Roll one service back to its previous version.',
          inputSchema: z.object({ service: z.string() }),
          execute: async ({ service }) => `${service}: rolled back`,
        }),
      },
      toolApproval: { rollback: 'user-approval' },
    }),
})

export const handleSlackWebhook = async (request: Request): Promise<Response> =>
  bot.webhooks.slack(request)
