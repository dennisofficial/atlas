import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent } from '@byatlas/agent-sdk'

const provider = createOpenAICompatible({
  name: 'notes',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  ...(process.env.MODEL_API_KEY ? { apiKey: process.env.MODEL_API_KEY } : {}),
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')

const agent = createAgent({
  model,
  systemPrompt:
    'You keep a running incident notebook. Answer from the thread you can still read, and say when the thread no longer holds the answer.',
  compaction: { threshold: 0.75, keepRecentTokens: 12_000, toolResultChars: 1_500 },
})

const turns = [
  'Incident 4821: checkout returns 502 for one in ten requests. Start the notebook.',
  'The queue backlog grew from 40 to 900 messages in ten minutes.',
  'We restarted the payments worker and the 502 rate fell to 1 in 50.',
  'Write the current state of incident 4821 in one paragraph.',
]

for (const turn of turns) {
  const result = await agent.send(turn)
  console.log(`\n> ${turn}\n${result.text ?? '(no reply)'}`)
}

const thread = await agent.history()
console.log(`\nrows in this thread: ${thread.length}`)
