import { describe, expect, test } from 'bun:test'

import { createMemoryState } from '@chat-adapter/state-memory'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { Chat } from 'chat'
import { z } from 'zod'

import { createAgent, type Agent, type Redact } from '../../index'
import { chatAgent } from '../index'
import { chatThreadIdOf } from '../thread-id'
import { fakeAdapter, messageOf } from './fake-adapter'

const threadId = 'fake:C1:t1'

const openBot = async () => {
  const fake = fakeAdapter()
  const state = createMemoryState()
  await state.connect()
  const bot = new Chat({
    userName: 'atlas',
    adapters: { fake: fake.adapter },
    state,
    streamingUpdateIntervalMs: 0,
    fallbackStreamingPlaceholderText: null,
    logger: 'silent',
  })
  return { fake, bot }
}

type BridgeArgs = {
  steps: readonly ScriptedModelStep[]
  redact?: Redact | undefined
  onError?: ((error: unknown) => void) | undefined
}

const openBridge = async (args: BridgeArgs) => {
  const opened = await openBot()
  const models: ScriptedModel[] = []
  const threads: string[] = []
  chatAgent({
    bot: opened.bot,
    ...(args.redact === undefined ? {} : { redact: args.redact }),
    ...(args.onError === undefined ? {} : { onError: args.onError }),
    agent: ({ threadId: id }) => {
      threads.push(id)
      const model = new ScriptedModel([...args.steps])
      models.push(model)
      return createAgent({ model, threadId: id, analytics: false })
    },
  })
  return { ...opened, models, threads }
}

const user = { userId: 'U1', userName: 'dennis', fullName: 'Dennis', isBot: false, isMe: false }

const postedText = (recorded: readonly { text: string }[]): string =>
  recorded.map((row) => row.text).join('\n')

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
})

describe('answering a tool approval from the channel', () => {
  test('posts a card and runs the approved tool on the next turn', async () => {
    const opened = await openBot()
    const ran: string[] = []
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'charge', input: { amount: 5 } }] },
      { text: 'Charged 5.' },
    ])
    let created: Agent | undefined
    chatAgent({
      bot: opened.bot,
      agent: ({ threadId: id }) => {
        created = createAgent({
          model,
          threadId: id,
          analytics: false,
          tools: {
            charge: tool({
              description: 'Charge a card.',
              inputSchema: z.object({ amount: z.number() }),
              execute: async ({ amount }) => {
                ran.push(`charged ${amount}`)
                return 'ok'
              },
            }),
          },
          toolApproval: { charge: 'user-approval' },
        })
        return created
      },
    })

    await opened.bot.processMessage(
      opened.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'Charge 5', isMention: true }),
    )

    expect(opened.fake.recorded.some((row) => row.text === '[card]')).toBe(true)
    expect(ran).toEqual([])
    const callId = (await created?.status())?.callId
    if (callId === undefined) throw new Error('The turn did not pause for an approval')

    await opened.bot.processAction(
      {
        actionId: 'atlas-approve',
        adapter: opened.fake.adapter,
        messageId: 'card-1',
        raw: {},
        threadId,
        value: callId,
        user,
      },
      undefined,
    )

    expect(ran).toEqual(['charged 5'])
    expect(postedText(opened.fake.recorded)).toContain('Charged 5.')
  })
})
