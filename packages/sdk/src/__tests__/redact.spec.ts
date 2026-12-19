import { describe, expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { z } from 'zod'

import { type Agent, restoreChat } from '../index'
import { redactSecrets, SECRET_PATTERNS } from '../redact'
import { asAiSdkAgent } from '../vercel'
import { toUIMessageStream } from '../vercel/ui-stream'
import { withChat, type Chat } from './chat-fixture'

const SECRET = 'correct-horse-battery-staple-42'

const leakyTools = {
  leak: tool({
    description: 'returns a secret',
    inputSchema: z.object({ token: z.string() }),
    execute: async ({ token }) => `ran with ${token}`,
  }),
}

const leakySteps = [
  { calls: [{ callId: 'c1', name: 'leak', input: { token: SECRET } }] },
  { text: `stored ${SECRET}` },
]

const agentWithSecrets = (chat: Chat): Agent =>
  chat.agentOn({
    model: new ScriptedModel([...leakySteps]),
    tools: leakyTools,
    redact: redactSecrets({ values: [SECRET] }),
  })

const streamText = async (stream: ReadableStream<unknown>): Promise<string> => {
  const chunks: unknown[] = []
  const reader = stream.getReader()
  for (;;) {
    const next = await reader.read()
    if (next.done === true) break
    chunks.push(next.value)
  }
  return JSON.stringify(chunks)
}

describe('redactSecrets', () => {
  test('rewrites a named value wherever it appears in a nested value', () => {
    const redact = redactSecrets({ values: [SECRET] })
    const input = { env: { GITHUB: `x ${SECRET} y` }, list: [SECRET] }
    expect(JSON.stringify(redact(input, { kind: 'tool-output' }))).not.toContain(SECRET)
  })

  test('keeps keys and non-string values', () => {
    const redact = redactSecrets()
    expect(redact({ count: 3, ready: true }, { kind: 'tool-input' })).toEqual({
      count: 3,
      ready: true,
    })
  })

  test('rewrites the common credential shapes', () => {
    const redact = redactSecrets()
    const token = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
    expect(redact(`Authorization: ${token}`, { kind: 'text' })).not.toContain(token)
    expect(SECRET_PATTERNS.length).toBeGreaterThan(5)
  })

  test('accepts extra patterns', () => {
    const redact = redactSecrets({ patterns: [{ pattern: /hunter2/g, replacement: '[redacted]' }] })
    expect(redact('password is hunter2', { kind: 'text' })).toBe('password is [redacted]')
  })
})

describe('createAgent redaction', () => {
  test('keeps the named secret out of every stored row', async () => {
    await withChat(async (chat) => {
      const agent = agentWithSecrets(chat)
      await agent.send('go')

      const rows = await agent.history()
      expect(JSON.stringify(rows)).not.toContain(SECRET)
      expect(JSON.stringify(rows)).toContain('[redacted]')

      const restored = await restoreChat({
        agent,
        includeToolInputs: true,
        includeToolResults: true,
      })
      expect(JSON.stringify(restored)).not.toContain(SECRET)
    })
  })

  test('keeps the secret out of the in-process adapter stream', async () => {
    await withChat(async (chat) => {
      const agent = agentWithSecrets(chat)
      const adapter = asAiSdkAgent(agent, { tools: leakyTools })
      const reply = await adapter.stream({ prompt: 'go' })
      for await (const part of reply.fullStream) {
        if (part.type === 'error') throw part.error
      }
      expect(JSON.stringify(await reply.text)).not.toContain(SECRET)
    })
  })
})

describe('toUIMessageStream redaction', () => {
  test('rewrites text and tool values the store still holds', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: leakySteps, tools: leakyTools })
      await agent.send('go')
      const rows = (await agent.snapshot?.())?.rows ?? []

      const plain = await streamText(toUIMessageStream(rows, { includeToolResults: true }))
      const redacted = await streamText(
        toUIMessageStream(rows, {
          includeToolResults: true,
          includeToolInputs: true,
          redact: redactSecrets({ values: [SECRET] }),
        }),
      )

      expect(plain).toContain(SECRET)
      expect(redacted).not.toContain(SECRET)
    })
  })
})
