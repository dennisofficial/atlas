import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import {
  createAgent,
  ELane,
  subscriptionsPlugin,
  type Agent,
  type SubscriptionAdapter,
  type SubscriptionNotice,
} from '../index'

type AdapterCall = { target: string; signal: AbortSignal; emit: (n: SubscriptionNotice) => void }
type ToolResult = { output: unknown; error: { message: string } | undefined }

const adapterOf = (provider: string): { adapter: SubscriptionAdapter; calls: AdapterCall[] } => {
  const calls: AdapterCall[] = []
  const subscribe = (args: AdapterCall): void => {
    calls.push(args)
  }
  return { calls, adapter: { provider, description: `${provider} events`, subscribe } }
}

const objectOf = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) throw new Error('expected an object')
  return value as Record<string, unknown>
}

const arrayOf = (value: unknown): readonly unknown[] => {
  if (!Array.isArray(value)) throw new Error('expected an array')
  return value
}

const stringOf = (value: unknown): string => {
  if (typeof value !== 'string') throw new Error('expected a string')
  return value
}

const subscriptionResultsOf = async (agent: Agent): Promise<readonly ToolResult[]> => {
  const rows = await agent.history()
  return rows.flatMap((row) =>
    row.type === 'tool-result' && row.name === 'subscription'
      ? [{ output: row.output, error: row.error }]
      : [],
  )
}

const listedOf = (result: ToolResult | undefined): readonly Record<string, unknown>[] =>
  arrayOf(objectOf(result?.output).subscriptions).map(objectOf)

const userTextsOf = (model: ScriptedModel, index: number): readonly string[] =>
  (model.requests[index]?.assembled.messages ?? []).flatMap((entry) =>
    entry.message.role === 'user'
      ? entry.message.content.flatMap((part) => (part.type === 'text' ? [part.text] : []))
      : [],
  )

const subscribeCall = (callId: string, provider: string, target: string) => ({
  callId,
  name: 'subscription',
  input: { action: 'subscribe', provider, target },
})

const listCall = (callId: string) => ({
  callId,
  name: 'subscription',
  input: { action: 'list' },
})

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))

const turnWatcher = (agent: Agent): { ended: Promise<void>; count: () => number } => {
  let turns = 0
  const ended = Promise.withResolvers<void>()
  agent.on('turn-end', () => {
    turns += 1
    ended.resolve()
  })
  return { ended: ended.promise, count: () => turns }
}

describe('subscriptionsPlugin subscribe and list', () => {
  test('subscribes once, returns the existing subscription and lists it', async () => {
    const { adapter, calls } = adapterOf('demo')
    const plugin = subscriptionsPlugin({ adapters: [adapter] })
    const target = 'https://example.test/feed'
    const model = new ScriptedModel([
      { calls: [subscribeCall('s1', 'demo', target)] },
      { calls: [subscribeCall('s2', 'demo', target)] },
      { calls: [listCall('l1')] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, plugins: [plugin], analytics: false })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    const [first, second, listed] = await subscriptionResultsOf(agent)
    const subscriptionId = stringOf(objectOf(first?.output).subscriptionId)
    expect(objectOf(first?.output).existed).toBe(false)
    expect(objectOf(second?.output)).toMatchObject({ subscriptionId, existed: true })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.target).toBe(target)
    expect(calls[0]?.signal.aborted).toBe(false)
    const [subscription] = listedOf(listed)
    expect(subscription).toMatchObject({ id: subscriptionId, provider: 'demo', target })
    expect(stringOf(subscription?.label)).not.toBe('')
    await plugin.close()
  })

  test('refuses an unknown provider and a failing adapter', async () => {
    const { adapter, calls } = adapterOf('demo')
    const broken: SubscriptionAdapter = {
      provider: 'broken',
      description: 'Broken events',
      subscribe: () => {
        throw new Error('the source is unreachable')
      },
    }
    const plugin = subscriptionsPlugin({ adapters: [adapter, broken] })
    const model = new ScriptedModel([
      { calls: [subscribeCall('s1', 'nope', 'feed')] },
      { calls: [subscribeCall('s2', 'broken', 'feed')] },
      { calls: [listCall('l1')] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, plugins: [plugin], analytics: false })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    const [unknown, failed, listed] = await subscriptionResultsOf(agent)
    expect(unknown?.output).toBeUndefined()
    expect(unknown?.error?.message).toContain('Unknown provider "nope"')
    expect(unknown?.error?.message).toContain('demo')
    expect(failed?.error?.message).toContain('the source is unreachable')
    expect(calls).toHaveLength(0)
    expect(listedOf(listed)).toHaveLength(0)
    await plugin.close()
  })
})

describe('subscriptionsPlugin notices', () => {
  test('a notice emitted during subscribe reaches the active turn', async () => {
    const adapter: SubscriptionAdapter = {
      provider: 'demo',
      description: 'Demo events',
      subscribe: ({ emit }) => {
        emit({ text: 'the feed changed' })
      },
    }
    const plugin = subscriptionsPlugin({ adapters: [adapter] })
    const model = new ScriptedModel([
      { calls: [subscribeCall('s1', 'demo', 'feed')] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, plugins: [plugin], analytics: false })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(model.requests).toHaveLength(2)
    const texts = userTextsOf(model, 1)
    expect(texts.some((text) => text.includes('the feed changed'))).toBe(true)
    expect(texts.some((text) => text.startsWith('<system-notice kind="demo">'))).toBe(true)
    const notice = (await agent.history()).find(
      (row) => row.type === 'user-said' && row.text === 'the feed changed',
    )
    if (notice?.type !== 'user-said') throw new Error('the notice was not stored')
    expect(notice.lane).toBe(ELane.Notice)
    expect(notice.sender?.session).toBe('demo')
    await plugin.close()
  })

  test('an idle notice starts a fresh turn and a terminal notice ends the subscription', async () => {
    const { adapter, calls } = adapterOf('demo')
    const plugin = subscriptionsPlugin({ adapters: [adapter] })
    const model = new ScriptedModel([
      { calls: [subscribeCall('s1', 'demo', 'feed')] },
      { text: 'first' },
      { text: 'second' },
    ])
    const agent = createAgent({ model, plugins: [plugin], analytics: false })

    await agent.send('go')
    const call = calls[0]
    if (call === undefined) throw new Error('the adapter was not subscribed')

    const watcher = turnWatcher(agent)
    call.emit({ text: 'the feed is finished', done: true })
    await watcher.ended

    expect(call.signal.aborted).toBe(true)
    expect(model.requests).toHaveLength(3)
    const texts = userTextsOf(model, 2)
    expect(texts.some((text) => text.includes('the feed is finished'))).toBe(true)
    expect(texts.some((text) => text.startsWith('<system-notice kind="demo">'))).toBe(true)

    call.emit({ text: 'a late notice' })
    await settle()
    expect(watcher.count()).toBe(1)
    await plugin.close()
  })
})

describe('subscriptionsPlugin endings', () => {
  test('unsubscribe aborts the signal and ignores a late notice', async () => {
    const { adapter, calls } = adapterOf('demo')
    const plugin = subscriptionsPlugin({ adapters: [adapter] })
    const unsubscribeInput = { action: 'unsubscribe', subscriptionId: '' }
    const model = new ScriptedModel([
      { calls: [subscribeCall('s1', 'demo', 'feed')] },
      { text: 'subscribed' },
      { calls: [{ callId: 'u1', name: 'subscription', input: unsubscribeInput }] },
      { text: 'unsubscribed' },
    ])
    const agent = createAgent({ model, plugins: [plugin], analytics: false })

    await agent.send('go')
    const [subscribed] = await subscriptionResultsOf(agent)
    unsubscribeInput.subscriptionId = stringOf(objectOf(subscribed?.output).subscriptionId)
    await agent.send('stop')

    const [, unsubscribed] = await subscriptionResultsOf(agent)
    expect(unsubscribed?.error).toBeUndefined()
    const call = calls[0]
    if (call === undefined) throw new Error('the adapter was not subscribed')
    expect(call.signal.aborted).toBe(true)

    const watcher = turnWatcher(agent)
    call.emit({ text: 'after unsubscribe' })
    await settle()
    expect(watcher.count()).toBe(0)
    await plugin.close()
  })

  test('close aborts every subscription and ignores late notices', async () => {
    const { adapter, calls } = adapterOf('demo')
    const plugin = subscriptionsPlugin({ adapters: [adapter] })
    const model = new ScriptedModel([
      { calls: [subscribeCall('s1', 'demo', 'feed')] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, plugins: [plugin], analytics: false })

    await agent.send('go')
    const call = calls[0]
    if (call === undefined) throw new Error('the adapter was not subscribed')

    await plugin.close()
    expect(call.signal.aborted).toBe(true)

    const watcher = turnWatcher(agent)
    call.emit({ text: 'after close' })
    await settle()
    expect(watcher.count()).toBe(0)
    const late = (await agent.history()).filter(
      (row) => row.type === 'user-said' && row.text === 'after close',
    )
    expect(late).toHaveLength(0)
  })

  test('close cancels a subscribe that has not settled', async () => {
    let started: () => void = () => undefined
    const began = new Promise<void>((resolve) => {
      started = resolve
    })
    let signal: AbortSignal | undefined
    const adapter: SubscriptionAdapter = {
      provider: 'slow',
      description: 'Slow events',
      subscribe: (args) => {
        signal = args.signal
        started()
        return new Promise<void>((_resolve, reject) => {
          args.signal.addEventListener('abort', () => reject(new Error('subscribe cancelled')), {
            once: true,
          })
        })
      },
    }
    const plugin = subscriptionsPlugin({ adapters: [adapter] })
    const model = new ScriptedModel([
      { calls: [subscribeCall('s1', 'slow', 'feed')] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, plugins: [plugin], analytics: false })
    const pending = agent.send('go')
    await began
    await plugin.close()
    const outcome = await pending
    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(signal?.aborted).toBe(true)
    const [failed] = await subscriptionResultsOf(agent)
    expect(failed?.error?.message).toContain('subscribe cancelled')
  })
})
