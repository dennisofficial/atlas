import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, sqliteRuntime } from '@byatlas/agent-sdk'

const runtime = sqliteRuntime('./review.sqlite')

const agent = createAgent({
  runtime,
  threadId: 'review-7',
  model: anthropic('claude-opus-4-5'),
  maxSteps: 10,
})

try {
  const turn = agent.send('Summarise the open review comments.')

  const paused = await agent.pause()
  console.log('after pause:', paused.status)

  const suspended = await turn
  console.log('turn ended:', suspended.status)

  if (paused.status === 'paused') {
    const resumed = await agent.resume()
    console.log('after resume:', resumed.status)
  }

  const stopped = await agent.stop()
  console.log('after stop:', stopped.status)
} finally {
  await runtime.close()
}
