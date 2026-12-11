import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, fileStore } from '@byatlas/agent-sdk'

const store = fileStore('./threads')

const first = createAgent({
  model: anthropic('claude-opus-4-5'),
  store,
  threadId: 'demo',
})
await first.send('Remember that my name is Ada.')

const resumed = createAgent({
  model: anthropic('claude-opus-4-5'),
  store,
  threadId: 'demo',
})
console.log(await resumed.lastText())
