import { afterAll, describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../index'
import { postgresBackend, postgresPool, suite, threadOf } from './runtime-fixtures/backends'

const pool = postgresPool()

if (pool !== undefined) {
  const backend = postgresBackend(pool)

  afterAll(async () => {
    await pool.end()
  })

  suite(backend)

  test('closing a postgres runtime leaves the pool usable', async () => {
    const runtime = backend.make()
    const thread = threadOf('postgres-close')
    await runtime.enqueue({ threadId: thread, draft: { type: 'user-said', text: 'still here' } })
    await runtime.close()
    const reopened = backend.make()
    try {
      expect(await reopened.load(thread)).toHaveLength(0)
      expect(
        await reopened.enqueue({ threadId: thread, draft: { type: 'user-said', text: 'after' } }),
      ).toBe(2)
    } finally {
      await reopened.close()
    }
  })

  describe('postgres facade', () => {
    const agentOf = (thread: string) =>
      createAgent({
        model: new ScriptedModel([{ text: 'answered' }]),
        runtime: backend.make(),
        threadId: thread,
        analytics: false,
      })

    test('answers an enqueued turn and a fresh agent resumes the same thread', async () => {
      const thread = threadOf('postgres-facade')
      const first = agentOf(thread)
      expect(await first.enqueue('first question')).toBe(1)
      const answered = await first.resume()
      expect(answered.status).toBe(ETurnStatus.Completed)
      expect(answered.text).toBe('answered')

      const second = agentOf(thread)
      expect((await second.history()).length).toBeGreaterThan(0)
      expect(await second.enqueue('second question')).toBe(2)
      const resumed = await second.resume()
      expect(resumed.status).toBe(ETurnStatus.Completed)
      expect(resumed.text).toBe('answered')
    })
  })
}
