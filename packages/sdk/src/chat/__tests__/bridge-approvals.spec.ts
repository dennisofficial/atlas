import { describe, expect, test } from 'bun:test'

import { tool } from 'ai'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import { createAgent, type Agent } from '../../index'
import { chatAgent } from '../index'

import { messageOf, openBot, postedText, threadId, user } from './bridge-fixture'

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
