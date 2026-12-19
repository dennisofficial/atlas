import { describe, expect, test } from 'bun:test'

import { createMemoryState } from '@chat-adapter/state-memory'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { Chat } from 'chat'
import { z } from 'zod'

import { createAgent, type Agent, type Redact } from '../../index'
import { chatAgent, type ChatAgentOptions } from '../index'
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
  authorizeApproval?: ChatAgentOptions['authorizeApproval']
  approvals?: boolean | undefined
  maxAgents?: number | undefined
  onAgent?: ((agent: Agent, threadId: string) => void) | undefined
}

const openBridge = async (args: BridgeArgs) => {
  const opened = await openBot()
  const models: ScriptedModel[] = []
  const threads: string[] = []
  chatAgent({
    bot: opened.bot,
    ...(args.redact === undefined ? {} : { redact: args.redact }),
    ...(args.onError === undefined ? {} : { onError: args.onError }),
    ...(args.approvals === undefined ? {} : { approvals: args.approvals }),
    ...(args.maxAgents === undefined ? {} : { maxAgents: args.maxAgents }),
    ...(args.authorizeApproval === undefined ? {} : { authorizeApproval: args.authorizeApproval }),
    agent: ({ threadId: id }) => {
      threads.push(id)
      const model = new ScriptedModel([...args.steps])
      models.push(model)
      const agent = createAgent({ model, threadId: id, analytics: false })
      args.onAgent?.(agent, id)
      return agent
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

describe('answering a tool approval from the channel', () => {
  const openApproval = async (args: { approvals?: boolean | undefined } = {}) => {
    const opened = await openBot()
    const ran: string[] = []
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'charge', input: { amount: 5 } }] },
      { text: 'Charged 5.' },
    ])
    let created: Agent | undefined
    chatAgent({
      bot: opened.bot,
      ...(args.approvals === undefined ? {} : { approvals: args.approvals }),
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
    return { ...opened, ran, created: () => created }
  }

  const press = async (args: {
    opened: Awaited<ReturnType<typeof openApproval>>
    callId: string
    user: typeof user
    actionId?: string
  }) => {
    await args.opened.bot.processAction(
      {
        actionId: args.actionId ?? 'atlas-approve',
        adapter: args.opened.fake.adapter,
        messageId: 'card-1',
        raw: {},
        threadId,
        value: args.callId,
        user: args.user,
      },
      undefined,
    )
  }

  test('posts a card and runs the approved tool on the next turn', async () => {
    const opened = await openApproval()

    await opened.bot.processMessage(
      opened.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'Charge 5', isMention: true }),
    )

    expect(opened.fake.recorded.some((row) => row.text === '[card]')).toBe(true)
    expect(opened.ran).toEqual([])
    const callId = (await opened.created()?.status())?.callId
    if (callId === undefined) throw new Error('The turn did not pause for an approval')

    await press({ opened, callId, user })

    expect(opened.ran).toEqual(['charged 5'])
    expect(postedText(opened.fake.recorded)).toContain('Charged 5.')
  })

  test('refuses an approval from someone other than the starter', async () => {
    const opened = await openApproval()

    await opened.bot.processMessage(
      opened.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'Charge 5', isMention: true }),
    )
    const callId = (await opened.created()?.status())?.callId
    if (callId === undefined) throw new Error('The turn did not pause for an approval')

    await press({
      opened,
      callId,
      user: { ...user, userId: 'U2', userName: 'someone-else' },
    })

    expect(opened.ran).toEqual([])
    expect(postedText(opened.fake.recorded)).toContain('Only the person who started')
  })

  test('lets the starter answer a second approval in the same thread', async () => {
    const opened = await openBot()
    const ran: string[] = []
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'charge', input: { amount: 5 } }] },
      { calls: [{ callId: 'c2', name: 'charge', input: { amount: 6 } }] },
      { text: 'Both charged.' },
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
    const press = async (callId: string): Promise<void> => {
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
    }

    await opened.bot.processMessage(
      opened.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'Charge twice', isMention: true }),
    )
    const first = (await created?.status())?.callId
    if (first === undefined) throw new Error('The turn did not pause for the first approval')
    await press(first)
    const second = (await created?.status())?.callId
    if (second === undefined) throw new Error('The turn did not pause for the second approval')
    await press(second)

    expect(ran).toEqual(['charged 5', 'charged 6'])
    expect(postedText(opened.fake.recorded)).toContain('Both charged.')
  })

  test('offers a plain text notice when approvals are turned off', async () => {
    const opened = await openApproval({ approvals: false })

    await opened.bot.processMessage(
      opened.fake.adapter,
      threadId,
      messageOf({ id: 'm1', threadId, text: 'Charge 5', isMention: true }),
    )

    expect(opened.fake.recorded.some((row) => row.text === '[card]')).toBe(false)
    expect(postedText(opened.fake.recorded)).toContain('Approvals are off')
    expect(opened.ran).toEqual([])
  })
})
