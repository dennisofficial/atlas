import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent } from '@byatlas/agent-sdk'
import { createInterface } from 'node:readline/promises'

const provider = createOpenAICompatible({
  name: 'local',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')

const agent = createAgent({
  model,
  systemPrompt: [
    'You plan short trips. Reply with one line per day, at most five lines.',
    'Reuse every detail the traveller already gave you before asking anything.',
    'Ask exactly one question when the request is too vague to plan.',
  ].join('\n'),
})

let streamed = false

agent.on('chunk', ({ chunk }) => {
  if (chunk.type === 'text-start') {
    if (streamed) process.stdout.write('\n\n')
    return
  }
  if (chunk.type !== 'text-delta') return
  streamed = true
  process.stdout.write(chunk.text)
})

async function ask(text: string): Promise<void> {
  streamed = false

  const outcome = await agent.send(text)

  if (outcome.status === 'failed') {
    console.error(`\nplan! ${outcome.message}`)
    return
  }
  if (outcome.status === 'interrupted') {
    console.error('\nplan! stopped before the answer finished')
    return
  }
  if (outcome.status !== 'completed') {
    console.error(`\nplan! the turn ended ${outcome.status}`)
    return
  }
  if (!streamed && outcome.text !== undefined) process.stdout.write(outcome.text)
}

const terminal = createInterface({ input: process.stdin, output: process.stdout })

terminal.on('SIGINT', () => {
  agent.interrupt()
  terminal.close()
})

process.stdout.write('you> ')
for await (const line of terminal) {
  const text = line.trim()
  if (text.length === 0) {
    process.stdout.write('you> ')
    continue
  }
  if (text === 'quit') break
  process.stdout.write('\nplan> ')
  await ask(text)
  process.stdout.write('\nyou> ')
}

const history = await agent.history()
const asked = history.filter((event) => event.type === 'user-said')
console.log(`\nbye. ${asked.length} questions kept in this thread.`)
