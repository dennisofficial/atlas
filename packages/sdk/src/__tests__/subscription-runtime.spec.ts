import { tool } from 'ai'
import { z } from 'zod'
import { expect, test } from 'bun:test'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  ETurnStatus,
  createAgent,
  sqliteRuntime,
  subscriptionsPlugin,
  type SubscriptionNotice,
} from '../index'

const setup = {
  calls: [
    { callId: 'start', name: 'subscription', input: { action: 'subscribe', provider: 'build' } },
  ],
}

test('a durable subscription delivers into the runtime inbox for the worker', async () => {
  const runtime = sqliteRuntime(':memory:')
  const ready = Promise.withResolvers<void>()
  const senders: ((notice: SubscriptionNotice) => void)[] = []
  const plugin = subscriptionsPlugin({
    adapters: [
      {
        provider: 'build',
        description: 'Build results',
        subscribe: ({ emit }) => {
          senders.push(emit)
        },
      },
    ],
  })
  try {
    const model = new ScriptedModel([setup, { text: 'waiting' }, { text: 'received' }])
    const agent = createAgent({
      model,
      runtime: {
        ...runtime,
        enqueue: async (args) => {
          const receipt = await runtime.enqueue(args)
          if (args.draft.type === 'user-said' && args.draft.text === 'build done') ready.resolve()
          return receipt
        },
      },
      plugins: [plugin],
    })
    await agent.send('go')
    const emit = senders[0]
    if (!emit) throw new Error('Expected an active subscription')
    emit({ text: 'build done', done: true })
    await ready.promise
    expect(model.requests).toHaveLength(2)
    expect((await agent.resume()).text).toBe('received')
    expect(JSON.stringify(model.requests[2]?.assembled)).toContain('build done')
  } finally {
    await plugin.close()
    await runtime.close()
  }
})

test('a terminal notice during interruption starts a fresh turn', async () => {
  const ready = Promise.withResolvers<void>()
  let deliver: ((notice: SubscriptionNotice) => void) | undefined
  const plugin = subscriptionsPlugin({
    adapters: [
      {
        provider: 'build',
        description: 'Build results',
        subscribe: ({ emit }) => {
          deliver = emit
        },
      },
    ],
  })
  const model = new ScriptedModel([
    setup,
    { text: 'waiting' },
    { calls: [{ callId: 'stop', name: 'cancel', input: {} }] },
    { text: 'received' },
  ])
  const agent = createAgent({
    model,
    plugins: [plugin],
    tools: {
      cancel: tool({
        inputSchema: z.object({}),
        execute: async () => {
          agent.interrupt()
          deliver?.({ text: 'terminal result', done: true })
          return 'interrupted'
        },
      }),
    },
  })
  try {
    await agent.send('watch')
    agent.on('turn-end', ({ outcome }) => {
      if (outcome.status === ETurnStatus.Completed) ready.resolve()
    })
    expect((await agent.send('interrupt')).status).toBe(ETurnStatus.Interrupted)
    await ready.promise
    expect(JSON.stringify(model.requests.at(-1)?.assembled)).toContain('terminal result')
  } finally {
    await plugin.close()
  }
})

test('rejects duplicate providers before installing any listener', () => {
  const adapter = { provider: 'build', description: 'Build results', subscribe: () => {} }
  expect(() => subscriptionsPlugin({ adapters: [adapter, adapter] })).toThrow('Duplicate provider')
})
