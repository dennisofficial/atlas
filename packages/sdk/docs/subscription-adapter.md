# Cookbook: push alerts into an idle agent

An on-call engineer should hear about a deploy or an error spike without asking. The alerts are already published on an in-process bus: `alerts.emit('event', …)` wakes whoever listens. Build a program that watches the bus with a `SubscriptionAdapter`, hands each event to the model as a notice, and ends when the bus publishes a close event.

You need Bun and an OpenAI-compatible model that supports tool calls. The source pushes, so the adapter never polls.

## 1. Describe the events and the bus

In an empty directory, install the dependencies and create `subscription-adapter.ts`. Add each TypeScript block below to that file, in order.

```sh
npm i @byatlas/agent-sdk ai@7 @ai-sdk/provider@4 @ai-sdk/openai-compatible zod@4
```

The bus emits one object per event. An alert carries text; a `closed` event means the source is finished, so the watch should end on it rather than wait for more. `ALERTS` stands in for a deploy script or a log shipper that emits on its own schedule.

```ts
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
```

An `EventEmitter` is the smallest source that pushes: when it emits, the adapter's listener runs at once. A real source is a Redis channel, a WebSocket frame or a webhook you forward into a bus like this one, and the adapter below changes only inside `subscribe`.

## 2. Set up the model and the prompt

```ts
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
```

`TARGET` is one fixed string the app decides, not a path or an ID the model supplies. The prompt names it, so the model does not have to infer it from the adapter description.

## 3. Turn one bus event into one notice

```ts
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
```

The whole adapter is four moves:
- Check `target` against the string the app allows, and throw otherwise. The model wrote that value, so the refusal message is what it reads back.
- Subscribe to the bus with one named handler, so the same function can be removed later.
- `emit({ text })` sends a notice. `emit({ text, done: true })` sends the last one: the plugin aborts `signal`, and the watch is over.
- Remove the handler on `signal` abort. Without that line the emitted `done: true` would leave a listener on the bus, and the agent would keep receiving events it can no longer deliver.

`subscribe` returns as soon as the listener is attached. The watch is the listener, not the call, so the tool call finishes while events keep arriving.

## 4. Wait for the turn a notice starts

```ts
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
```

`send()` resolves when the first turn ends. A successful subscribe call records `{ subscriptionId, existed }` in `tool-result.output`. A refused call records `error.message`. Read it instead of assuming the model subscribed: a refused target means there is nothing to watch, and waiting for a notice would hang.

A notice that starts its own turn is not attached to a `send()` you can await. `turn-end` is the seam: it carries the outcome, and the turn has written its events by then. The timeout is the difference between a broken adapter and a program that waits forever.

## 5. Emit one alert per idle turn

```ts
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
```

Each loop pass registers the listener, emits one event and waits for the turn that notice starts. The emit happens after the previous turn ended, so the agent is idle and the notice starts a fresh turn; an event published mid-turn is queued into the running turn instead.

Do not close the plugin after the first `send()`. A watch ends when its source ends, not when a turn does, and closing there removes the listener the idle wake needs. `close()` belongs at shutdown, in a `finally`, because it aborts every open watch and stops the plugin from accepting a new `subscribe`.

The three ways a watch ends belong to three different owners: `done: true` in a notice is the adapter's decision that its source has no more events; `unsubscribe` is the model's decision to stop listening; `close()` is your application's decision to shut down. None of them is automatic.

`listeners left: 0` is the evidence that the adapter cleaned up: the bus holds no handler after the last notice, and no timer or socket keeps the process alive.

## 6. Run it

```sh
export MODEL_BASE_URL=http://127.0.0.1:8080/v1
export MODEL_ID=qwen3
bun subscription-adapter.ts
```

With a model that follows the prompt, the output is:

```text
agent: Watching the alert bus.
subscription: 6f1c6d2e-8f3a-4a0e-9c7b-2f4d1a9c0b31
notice: deploy finished: api@3.4.0
agent: Deploy finished: api@3.4.0.
notice: error rate back under 1%
agent: The error rate is under 1%.
notice: the bus closed
agent: The alert bus closed.
listeners left: 0
```

The ID differs on each run. Run it again to see the same flow: the agent subscribes, three notices arrive, the last one ends the watch, and the process exits by itself.

Three things to try:
- After the loop, try `console.log(alerts.emit('event', { kind: 'closed' }))`. Expect `false`: the terminal notice already removed the listener. Don't wait for another turn.
- Change the target in the prompt to `other`. The adapter refuses it, the program prints `The agent did not subscribe, so nothing follows.`, and it exits without waiting.
- Remove the `alerts.off` line inside the abort listener. The output still ends, but `listeners left` prints `1`: the watch ended while the bus kept a handler, which is the leak the abort listener prevents.

## See a working example

[Open the complete alert watcher](../examples/subscription-adapter.ts). It is the file above. Copy it into your tutorial directory, run `bun subscription-adapter.ts`, and compare the output with step 6.
