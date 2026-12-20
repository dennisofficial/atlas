import { describe, expect, test } from 'bun:test'

import type { UIMessageChunk } from 'ai'

import { redactSecrets, restoreChat, toUIMessageStream, type Agent } from '../index'
import { withChat } from './chat-fixture'

const SECRET = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'

const redact = redactSecrets({ values: [SECRET] })

const errorTextsOf = async (agent: Agent): Promise<string[]> => {
  const texts: string[] = []
  const chunks = toUIMessageStream(eventsOf(agent)) as AsyncIterable<UIMessageChunk>
  for await (const chunk of chunks) {
    if (chunk.type === 'error') texts.push(chunk.errorText)
  }
  return texts
}

const eventsOf = (agent: Agent): AsyncIterable<{ type: string }> =>
  (async function* () {
    for await (const event of agent.events()) {
      yield event
      if (event.type === 'turn-end') return
    }
  })()

const failedSend = async (agent: Agent): Promise<void> => {
  await agent.send('hi').catch(() => undefined)
}

describe('a run failure with a configured redactor', () => {
  test('never stores, returns or streams the secret', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ redact, steps: [{ throws: new Error(`401 for ${SECRET}`) }] })
      const collected = errorTextsOf(agent)
      await failedSend(agent)
      const errors = await collected
      const rows = await agent.history()
      const failed = rows.flatMap((row) => (row.type === 'run-failed' ? [row.failure] : []))
      const restored = await restoreChat({ agent })
      const status = await agent.status()

      expect(failed).toHaveLength(1)
      expect(JSON.stringify(rows)).not.toContain(SECRET)
      expect(failed[0]?.message).not.toContain(SECRET)
      expect(restored.status.failure?.message).not.toContain(SECRET)
      expect(status.failure?.message).not.toContain(SECRET)
      expect(errors.join('')).not.toContain(SECRET)
      expect(errors.join('')).toContain('[redacted]')
    })
  })
})
