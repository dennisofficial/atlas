import { describe, expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent, type Redact } from '../../index'
import { liveText } from '../live-text'

const noop = tool({
  description: 'Do nothing.',
  inputSchema: z.object({}),
  execute: async () => 'ok',
})

const collect = async (stream: AsyncIterable<string>): Promise<string> => {
  const parts: string[] = []
  for await (const part of stream) parts.push(part)
  return parts.join('')
}

const start = async (args: { redact: Redact }) => {
  const agent = createAgent({
    model: new ScriptedModel([
      { text: 'Looking.', streamMs: 5, calls: [{ callId: 'c1', name: 'noop', input: {} }] },
      { text: 'Done.', streamMs: 5 },
    ]),
    analytics: false,
    tools: { noop },
  })
  const live = liveText({ agent, redact: args.redact })
  const running = agent.send('Go.')
  return { agent, live, running }
}

describe('streaming an agent reply into a channel', () => {
  test('separates the text of two steps with a paragraph break', async () => {
    const { agent, live, running } = await start({ redact: (value) => value })

    const text = await collect(live.stream)
    await running
    live.stop()

    expect(text).toBe('Looking.\n\nDone.')
    expect(live.streamed()).toBe(true)
    expect(await agent.lastText()).toBe('Done.')
  })

  test('redacts every delta before it leaves the process', async () => {
    const redact: Redact = (value) => (typeof value === 'string' ? 'X' : value)
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'abc', streamMs: 5 }]),
      analytics: false,
    })
    const live = liveText({ agent, redact })
    const running = agent.send('Go.')

    const text = await collect(live.stream)
    await running
    live.stop()

    expect(text).not.toContain('abc')
    expect(text.replaceAll('X', '')).toBe('')
  })

  test('reports no text when the turn waits for an approval', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ calls: [{ callId: 'c1', name: 'noop', input: {} }] }]),
      analytics: false,
      tools: { noop },
      toolApproval: { noop: 'user-approval' },
    })
    const live = liveText({ agent, redact: (value) => value })
    const running = agent.send('Go.')
    const text = await collect(live.stream)
    await running
    live.stop()

    expect(text).toBe('')
    expect(live.streamed()).toBe(false)
  })
})
