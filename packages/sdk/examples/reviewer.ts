import { anthropic } from '@ai-sdk/anthropic'
import { ELane, createAgent, subAgentsPlugin, type Agent } from '@byatlas/agent-sdk'
import { fileTools } from '@byatlas/agent-sdk/tools'

const NOTICE_TIMEOUT_MS = 120_000

const noticeFeed = (agent: Agent) => {
  const texts: string[] = []
  const waiters: (() => void)[] = []
  agent.on('event', ({ event }) => {
    if (event.type !== 'user-said' || event.lane !== ELane.Notice) return
    texts.push(event.text)
    for (const wake of waiters.splice(0)) wake()
  })
  const next = (): Promise<void> =>
    Promise.race([
      new Promise<void>((resolve) => waiters.push(resolve)),
      new Promise<void>((_resolve, reject) =>
        setTimeout(
          () => reject(new Error(`No sub-agent answer within ${NOTICE_TIMEOUT_MS} ms`)),
          NOTICE_TIMEOUT_MS,
        ),
      ),
    ])
  return { texts, next }
}

const spawned = async (agent: Agent): Promise<boolean> =>
  (await agent.history()).some(
    (event) => event.type === 'tool-result' && event.name === 'agent_spawn',
  )

const model = anthropic('claude-opus-4-5')
const files = fileTools({ root: process.cwd() })
const inspectTools = Object.fromEntries(
  Object.entries(files).filter(([name]) => name === 'read' || name === 'grep' || name === 'glob'),
)

const subAgents = subAgentsPlugin({
  model,
  tools: inspectTools,
  systemPrompt: 'Inspect the repository and report findings.',
  maxSteps: 8,
})

const agent = createAgent({ model, plugins: [subAgents] })
const feed = noticeFeed(agent)

try {
  const result = await agent.send('Use agent_spawn to check the installation steps in README.md.')
  console.log(result.status, result.text)
  if (feed.texts.length === 0 && !(await spawned(agent))) {
    console.log('The agent spawned no reviewer, so there is no answer to wait for.')
  } else {
    if (feed.texts.length === 0) await feed.next()
    for (const text of feed.texts) console.log('Reviewer:', text)
  }
} finally {
  await subAgents.close()
}
