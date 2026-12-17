import { EventEmitter } from 'node:events'

import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  ETurnStatus,
  createAgent,
  subscriptionsPlugin,
  type Agent,
  type SubscriptionAdapter,
} from '@byatlas/agent-sdk'

const TARGET = 'alerts'
const TURN_TIMEOUT_MS = 30_000

type Alert = { kind: 'alert'; text: string } | { kind: 'closed' }

const alerts = new EventEmitter()

const ALERTS: readonly Alert[] = [
  { kind: 'alert', text: 'deploy finished: api@3.4.0' },
  { kind: 'alert', text: 'error rate back under 1%' },
  { kind: 'closed' },
]

const provider = createOpenAICompatible({
  name: 'alerts',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')

const SYSTEM_PROMPT = [
  'You watch the alert bus for an on-call engineer.',
  'Call subscription once with action subscribe, provider alerts and target alerts.',
  'Each notice is one alert, and the notice that closes the bus ends the watch.',
  'Repeat the alert text in at most two sentences, then stop.',
].join('\n')

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const describe = (alert: Alert): string => (alert.kind === 'closed' ? 'the bus closed' : alert.text)

const alertAdapter: SubscriptionAdapter = {
  provider: 'alerts',
  description: `Watch the in-process alert bus for new alerts. Set target to ${TARGET}.`,
  subscribe: ({ target, signal, emit }) => {
    if (target !== TARGET) throw new Error(`This app only watches "${TARGET}"`)

    const handleAlert = (alert: Alert): void => {
      if (alert.kind === 'closed') {
        emit({ text: 'the alert bus closed', done: true })
        return
      }
      emit({ text: `alert: ${alert.text}` })
    }

    alerts.on('event', handleAlert)
    signal.addEventListener('abort', () => alerts.off('event', handleAlert), { once: true })
  },
}

const subscriptionIdOf = async (agent: Agent): Promise<string | undefined> => {
  const rows = await agent.history()
  for (const row of [...rows].reverse()) {
    if (row.type !== 'tool-result' || row.name !== 'subscription' || row.error) continue
    const output = row.output
    if (typeof output !== 'object' || output === null) continue
    const id = (output as { subscriptionId?: unknown }).subscriptionId
    if (typeof id === 'string') return id
  }
  return undefined
}

const nextTurn = (agent: Agent): Promise<void> =>
  new Promise((settle, fail) => {
    const timer = setTimeout(() => {
      off()
      fail(new Error(`No turn started within ${TURN_TIMEOUT_MS} ms`))
    }, TURN_TIMEOUT_MS)
    const off = agent.on('turn-end', ({ outcome }) => {
      clearTimeout(timer)
      off()
      if (outcome.status === ETurnStatus.Failed) fail(new Error(outcome.message))
      else settle()
    })
  })

const printTurn = async (agent: Agent): Promise<void> => {
  console.log('agent:', (await agent.lastText()) ?? '(no reply)')
}

const run = async (): Promise<void> => {
  const subscriptions = subscriptionsPlugin({
    adapters: [alertAdapter],
    onError: (error) => console.error('notice not delivered:', messageOf(error)),
  })

  try {
    const agent = createAgent({ model, plugins: [subscriptions], systemPrompt: SYSTEM_PROMPT })
    const first = await agent.send('Watch the alert bus and tell me what arrives.')
    if (first.status === ETurnStatus.Failed) throw new Error(first.message)
    await printTurn(agent)

    const subscriptionId = await subscriptionIdOf(agent)
    if (subscriptionId === undefined) {
      console.log('The agent did not subscribe, so nothing follows.')
      return
    }
    console.log('subscription:', subscriptionId)

    for (const alert of ALERTS) {
      const ended = nextTurn(agent)
      console.log('notice:', describe(alert))
      alerts.emit('event', alert)
      await ended
      await printTurn(agent)
    }
  } finally {
    await subscriptions.close()
    console.log('listeners left:', alerts.listenerCount('event'))
  }
}

try {
  await run()
} catch (error) {
  console.error('watch failed:', messageOf(error))
  process.exitCode = 1
}
