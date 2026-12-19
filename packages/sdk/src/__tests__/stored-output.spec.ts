import { afterAll, describe, expect, test } from 'bun:test'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import { createAgent, ETurnStatus, SdkOutputError, IdempotencyConflictError } from '../index'
import { postgresBackend, postgresPool, sqliteBackend, threadOf } from './runtime-fixtures/backends'

const pool = postgresPool()
afterAll(async () => pool?.end())

const output = z.object({ answer: z.number() })

for (const backend of [sqliteBackend, ...(pool ? [postgresBackend(pool)] : [])]) {
  describe(`${backend.name} stored output`, () => {
    test('losing the worker after the final record does not lose a validated reply', async () => {
      const threadId = threadOf('lost-worker')
      const runtime = backend.make()
      const model = new ScriptedModel([
        { calls: [{ callId: 'c1', name: 'final_answer', input: { answer: 7 } }] },
      ])
      const agent = createAgent({
        threadId,
        model,
        output,
        runtime: {
          ...runtime,
          claim: async (id) => {
            const lease = await runtime.claim(id)
            return {
              ...lease,
              mark: async (mark) => {
                if (mark?.status !== 'completed') await lease.mark?.(mark)
              },
            }
          },
        },
      })
      try {
        const { runId } = await agent.send('question')
        expect((await agent.resume()).status).toBe(ETurnStatus.Idle)
        expect(await runtime.readOutput({ threadId, output })).toEqual({ answer: 7 })
        expect(await runtime.readOutput({ threadId, output, runId })).toEqual({ answer: 7 })
      } finally {
        await runtime.close()
      }
    })

    test('a fresh agent resumes the recorded answer without calling the model', async () => {
      const threadId = threadOf('resume-answer')
      const runtime = backend.make()
      const first = createAgent({
        threadId,
        runtime,
        output,
        model: new ScriptedModel([
          { calls: [{ callId: 'c1', name: 'final_answer', input: { answer: 5 } }] },
        ]),
      })
      try {
        expect((await first.send('question')).output).toEqual({ answer: 5 })
        const model = new ScriptedModel([])
        const second = createAgent({ threadId, runtime, output, model })
        const resumed = await second.resume()
        expect(resumed.status).toBe(ETurnStatus.Idle)
        expect(model.requests).toHaveLength(0)
        expect(await runtime.readOutput({ threadId, output })).toEqual({ answer: 5 })
      } finally {
        await runtime.close()
      }
    })

    test('retries reuse a receipt and a later invalid reply cannot expose an older success', async () => {
      const threadId = threadOf('delivery')
      const runtime = backend.make()
      const model = new ScriptedModel([
        { calls: [{ callId: 'c1', name: 'final_answer', input: { answer: 42 } }] },
        { text: 'oops' },
        { calls: [{ callId: 'c3', name: 'final_answer', input: { answer: 12 } }] },
      ])
      const agent = createAgent({ threadId, runtime, model, output, outputRetries: 0 })
      const key = { idempotencyKey: 'webhook-1' }
      const current = () => runtime.readOutput({ threadId, output })
      try {
        const id = await agent.enqueue('first', key)
        const { runId } = await agent.resume()
        expect(await agent.enqueue('first', key)).toBe(id)
        await expect(agent.enqueue('wrong', key)).rejects.toThrow(IdempotencyConflictError)
        expect((await agent.resume()).status).toBe(ETurnStatus.Idle)
        expect(await current()).toEqual({ answer: 42 })
        await agent.enqueue('second')
        expect(await current()).toBeUndefined()
        await expect(agent.resume()).rejects.toThrow(SdkOutputError)
        expect(await current()).toBeUndefined()
        await agent.send('correct')
        expect(await current()).toEqual({ answer: 12 })
        expect(await runtime.readOutput({ threadId, output, runId })).toEqual({ answer: 42 })
      } finally {
        await runtime.close()
      }
    })

    test('a reader without a model can validate a completed reply by run ID after a restart', async () => {
      const threadId = threadOf('reader')
      const runtime = backend.make()
      const model = new ScriptedModel([
        { calls: [{ callId: 'c1', name: 'final_answer', input: { answer: 42 } }] },
      ])
      const agent = createAgent({ threadId, runtime, model, output })
      const { runId } = await agent.send('first')
      await runtime.close()

      const reader = backend.make()
      try {
        expect(await reader.readOutput({ threadId, output })).toEqual({ answer: 42 })
        expect(await reader.readOutput({ threadId, output, runId })).toEqual({ answer: 42 })
        expect(await reader.readOutput({ threadId, output, runId: 'other' })).toBeUndefined()
        expect(
          await reader.readOutput({ threadId: threadOf('other'), output, runId }),
        ).toBeUndefined()
        await expect(reader.readOutput({ threadId, output: z.string() })).rejects.toThrow(
          SdkOutputError,
        )
      } finally {
        await reader.close()
      }
    })
  })
}
