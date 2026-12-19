import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createMemoryState } from '@chat-adapter/state-memory'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { Chat } from 'chat'
import { describe, expect, test } from 'bun:test'

import { createAgent, sqliteRuntime } from '../../index'
import { chatAgent } from '../index'
import { fakeAdapter, messageOf } from './fake-adapter'

const threadId = 'fake:C1:t1'

describe('delivering a chat message through the durable inbox', () => {
  test('writes the message once, keyed by the platform message id', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'sdk-chat-inbox-'))
    const runtime = sqliteRuntime(join(directory, 'thread.sqlite'))
    try {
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
      const model = new ScriptedModel([{ text: 'Answered once.' }])
      chatAgent({
        bot,
        inbox: true,
        agent: ({ threadId: id }) =>
          createAgent({ model, runtime, threadId: id, analytics: false }),
      })
      const message = messageOf({ id: 'm1', threadId, text: 'Hi', isMention: true })

      await bot.processMessage(fake.adapter, threadId, message, { deduplicate: false })
      await bot.processMessage(fake.adapter, threadId, message, { deduplicate: false })

      expect(model.requests).toHaveLength(1)
      expect(fake.recorded.filter((row) => row.text.includes('Answered once.'))).toHaveLength(1)
      expect(fake.deleted).toHaveLength(1)
    } finally {
      await runtime.close()
      await rm(directory, { recursive: true, force: true })
    }
  })
})
