import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { createAgentUIStream, isToolUIPart, readUIMessageStream, tool, type UIMessage } from 'ai'
import { z } from 'zod'

import { asAiSdkAgent, createAgent, restoreChat, sqliteRuntime } from '../index'

const writeFile = (name: string): ScriptedModelStep => ({
  calls: [{ callId: name, name: 'write', input: { path: name } }],
})

const setup = async (steps: ScriptedModelStep[]) => {
  const directory = await mkdtemp(join(tmpdir(), 'sdk-ui-approval-'))
  const ran: string[] = []
  const tools = {
    write: tool({
      description: 'write a file',
      inputSchema: z.object({ path: z.string() }),
      needsApproval: true,
      execute: async ({ path }) => {
        ran.push(path)
        return `wrote ${path}`
      },
    }),
  }
  const agent = createAgent({
    model: new ScriptedModel([...steps, { text: 'done' }]),
    runtime: sqliteRuntime(join(directory, 'thread.sqlite')),
    tools,
    analytics: false,
  })
  const adapter = asAiSdkAgent(agent, { tools })
  const send = async (message: UIMessage) => {
    const stream = await createAgentUIStream({ agent: adapter, uiMessages: [message] })
    const previous = message.role === 'assistant' ? { message } : {}
    let latest: UIMessage | undefined
    for await (const update of readUIMessageStream({ stream, ...previous })) latest = update
    if (!latest) throw new Error('No assistant message streamed')
    return latest
  }
  const ask = () => send({ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'write' }] })
  const restore = async () => {
    const chat = await restoreChat({ agent, includeToolResults: true })
    const last = chat.messages.at(-1)
    if (!last) throw new Error('No saved message')
    return last
  }
  const answer = ({ message, approved }: { message: UIMessage; approved: boolean }) =>
    send({
      ...message,
      parts: message.parts.map((part) =>
        isToolUIPart(part) && part.state === 'approval-requested'
          ? { ...part, state: 'approval-responded', approval: { ...part.approval, approved } }
          : part,
      ),
    })
  return { ask, restore, answer, ran }
}

const states = (message: UIMessage) =>
  message.parts.filter(isToolUIPart).map(({ toolCallId, state }) => [toolCallId, state])

describe('approvals continue the same AI SDK assistant message', () => {
  for (const reload of [false, true]) {
    for (const approved of [false, true]) {
      test(`${approved ? 'approve' : 'deny'} a ${reload ? 'restored' : 'live'} tool call`, async () => {
        const chat = await setup([writeFile('a.txt')])
        const live = await chat.ask()
        const message = reload ? await chat.restore() : live
        expect(states(message)).toEqual([['a.txt', 'approval-requested']])
        const settled = await chat.answer({ message, approved })
        expect(states(settled)).toEqual([
          ['a.txt', approved ? 'output-available' : 'output-denied'],
        ])
        expect(states(await chat.restore())).toEqual(states(settled))
        expect(chat.ran).toEqual(approved ? ['a.txt'] : [])
      })
    }
  }

  test('each call in the same model step has one card until the batch settles', async () => {
    const chat = await setup([
      {
        calls: [
          { callId: 'a', name: 'write', input: { path: 'a.txt' } },
          { callId: 'b', name: 'write', input: { path: 'b.txt' } },
        ],
      },
    ])
    const question = await chat.ask()
    const first = await chat.answer({ message: question, approved: true })
    expect(states(first)).toEqual([
      ['a', 'output-available'],
      ['b', 'approval-requested'],
    ])
    const second = await chat.answer({ message: first, approved: false })
    expect(states(second)).toEqual([
      ['a', 'output-available'],
      ['b', 'output-denied'],
    ])
    expect(chat.ran).toEqual(['a.txt'])
  })

  test('the second approval updates its own call without replaying the first', async () => {
    const chat = await setup([writeFile('a.txt'), writeFile('b.txt')])
    const first = await chat.answer({ message: await chat.ask(), approved: true })
    expect(states(first)).toEqual([
      ['a.txt', 'output-available'],
      ['b.txt', 'approval-requested'],
    ])
    expect(chat.ran).toEqual(['a.txt'])
    const second = await chat.answer({ message: first, approved: true })
    expect(states(second)).toEqual([
      ['a.txt', 'output-available'],
      ['b.txt', 'output-available'],
    ])
    expect(chat.ran).toEqual(['a.txt', 'b.txt'])
  })
})
