import { describe, expect, test } from 'bun:test'

import { type Redact } from '../../index'
import { chatAgent } from '../index'
import { chatThreadIdOf } from '../thread-id'

import { messageOf, openBot, openBridge, postedText, threadId } from './bridge-fixture'

describe('chatThreadIdOf', () => {
  test('names one Atlas thread per Chat SDK thread and keeps it stable', () => {
    expect(chatThreadIdOf({ id: threadId })).toBe(`chat:${threadId}`)
    expect(chatThreadIdOf({ id: threadId })).toBe(chatThreadIdOf({ id: threadId }))
    expect(chatThreadIdOf({ id: 'fake:C1:t2' })).not.toBe(chatThreadIdOf({ id: threadId }))
  })
})

describe('answering a Chat SDK thread with an Atlas agent', () => {
  test('writes a mention into the mapped thread and posts the reply', async () => {
    const bridge = await openBridge({ steps: [{ text: 'Hello from Atlas.' }] })

    await bridge.bot.processMessage(
      bridge.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'Hi there', isMention: true }),
    )

    expect(bridge.threads).toEqual([`chat:${threadId}`])
    expect(postedText(bridge.fake.recorded)).toContain('Hello from Atlas.')
  })

  test('reuses the agent for the next message in the same thread', async () => {
    const bridge = await openBridge({
      steps: [{ text: 'First reply.' }, { text: 'Second reply.' }],
    })

    await bridge.bot.processMessage(
      bridge.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'One', isMention: true }),
    )
    await bridge.bot.processMessage(
      bridge.fake.adapter,
      threadId,
      messageOf({ id: 'm2', threadId, text: 'Two' }),
    )

    expect(bridge.threads).toEqual([`chat:${threadId}`])
    expect(postedText(bridge.fake.recorded)).toContain('Second reply.')
    expect(bridge.models[0]?.requests).toHaveLength(2)
  })

  test('runs a redelivered message once', async () => {
    const bridge = await openBridge({ steps: [{ text: 'Only once.' }] })
    const message = messageOf({ id: 'm1', threadId, text: 'Hi', isMention: true })

    await bridge.bot.processMessage(bridge.fake.adapter, threadId, message)
    await bridge.bot.processMessage(bridge.fake.adapter, threadId, message)

    expect(bridge.models[0]?.requests).toHaveLength(1)
    expect(bridge.fake.recorded.filter((row) => row.text.includes('Only once.'))).toHaveLength(1)
  })

  test('ignores a message with no text', async () => {
    const bridge = await openBridge({ steps: [] })

    await bridge.bot.processMessage(
      bridge.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: '   ' }),
    )

    expect(bridge.threads).toEqual([])
    expect(bridge.fake.recorded).toEqual([])
  })

  test('keeps a secret out of the channel', async () => {
    const redact: Redact = (value) =>
      typeof value === 'string' ? value.replaceAll('sk-live-123', '[secret]') : value
    const bridge = await openBridge({ steps: [{ text: 'The key is sk-live-123.' }], redact })

    await bridge.bot.processMessage(
      bridge.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'Show the key', isMention: true }),
    )

    const texts = postedText(bridge.fake.recorded)
    expect(texts).not.toContain('sk-live-123')
    expect(texts).toContain('[secret]')
  })

  test('keeps a secret split across deltas out of every streamed render', async () => {
    const secret = 'sk-live-123'
    const redact: Redact = (value) =>
      typeof value === 'string' ? value.replaceAll(secret, '[secret]') : value
    const bridge = await openBridge({
      steps: [{ text: `The key is ${secret}.`, streamMs: 4 }],
      redact,
    })

    await bridge.bot.processMessage(
      bridge.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'Show the key', isMention: true }),
    )

    const leaked = bridge.fake.recorded.filter((row) => row.text.includes(secret))
    expect(leaked).toEqual([])
    expect(postedText(bridge.fake.recorded)).toContain('[secret]')
  })

  test('reports a handler failure instead of failing the webhook', async () => {
    const failures: unknown[] = []
    const opened = await openBot()
    chatAgent({
      bot: opened.bot,
      onError: (error) => failures.push(error),
      agent: () => {
        throw new Error('no model')
      },
    })

    await opened.bot.processMessage(
      opened.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'Hi', isMention: true }),
    )

    expect(failures).toHaveLength(1)
    expect(failures[0]).toBeInstanceOf(Error)
  })

  test('keeps the agent a thread is building while the bound is reached', async () => {
    const closed: string[] = []
    let markStarted: (() => void) | undefined
    const firstChunk = new Promise<void>((resolve) => {
      markStarted = resolve
    })
    const bridge = await openBridge({
      steps: [{ text: 'a slow reply', streamMs: 80 }],
      maxAgents: 1,
      onAgent: (agent, id) => {
        agent.close = async () => {
          closed.push(id)
          return agent.status()
        }
        agent.on('chunk', (event) => {
          if (event.chunk.type === 'text-delta') markStarted?.()
        })
      },
    })

    const one = bridge.bot.processMessage(
      bridge.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'One', isMention: true }),
    )
    await firstChunk
    const two = bridge.bot.processMessage(
      bridge.fake.adapter,
      'fake:C1:t2',
      messageOf({ id: 'm2', threadId: 'fake:C1:t2', text: 'Two', isMention: true }),
    )
    await Promise.all([one, two])

    expect(closed).not.toContain('chat:fake:C1:t2')
  })

  test('closes the least recently used agent when the cache passes its bound', async () => {
    const closed: string[] = []
    const bridge = await openBridge({
      steps: [{ text: 'first' }, { text: 'second' }],
      maxAgents: 1,
      onAgent: (agent, id) => {
        agent.close = async () => {
          closed.push(id)
          return agent.status()
        }
      },
    })

    await bridge.bot.processMessage(
      bridge.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'One', isMention: true }),
    )
    await bridge.bot.processMessage(
      bridge.fake.adapter,
      'fake:C1:t2',
      messageOf({ id: 'm2', threadId: 'fake:C1:t2', text: 'Two', isMention: true }),
    )

    expect(closed).toContain(`chat:${threadId}`)
  })
})
