import { afterAll, describe, expect, test } from 'bun:test'
import { tool } from 'ai'
import { z } from 'zod'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  createAgent,
  EAgentStatus,
  ETurnStatus,
  RuntimeBusyError,
  SdkApprovalError,
  SdkOutputError,
  sqliteRuntime,
} from '../index'
import {
  postgresBackend,
  postgresPool,
  sqliteBackend,
  threadOf,
  type Backend,
} from './runtime-fixtures/backends'

const lifecycle = (backend: Backend) => {
  describe(`${backend.name} lifecycle through createAgent`, () => {
    test('inspect never starts work, completed survives idle and new input reopens it', async () => {
      const runtime = backend.make()
      const model = new ScriptedModel([{ text: 'first' }, { text: 'second' }])
      const options = { runtime, threadId: threadOf('progress'), model }
      const worker = createAgent(options)
      const observer = createAgent({
        ...options,
        model: () => {
          throw new Error('unexpected model')
        },
      })
      try {
        expect(await observer.status()).toEqual({ status: EAgentStatus.Idle, pendingInputs: 0 })
        await worker.enqueue('A')
        expect(await observer.status()).toEqual({
          status: EAgentStatus.Recoverable,
          pendingInputs: 1,
        })
        expect(await worker.history()).toEqual([])
        expect((await worker.resume()).text).toBe('first')
        expect((await observer.status()).status).toBe(EAgentStatus.Completed)
        expect((await worker.resume()).status).toBe(ETurnStatus.Idle)
        expect((await observer.status()).status).toBe(EAgentStatus.Completed)
        await worker.enqueue('B')
        expect((await observer.status()).status).toBe(EAgentStatus.Recoverable)
        expect((await worker.resume()).text).toBe('second')
        expect(model.requests).toHaveLength(2)
      } finally {
        await runtime.close()
      }
    })

    test('stop while awaiting approval denies the call, rejects stale answers and releases ownership', async () => {
      const runtime = backend.make()
      const model = new ScriptedModel([
        { calls: [{ callId: 'c1', name: 'act', input: {} }] },
        { text: 'fresh' },
      ])
      const effects: string[] = []
      const tools = {
        act: tool({
          inputSchema: z.object({}),
          needsApproval: true,
          execute: async () => effects.push('done'),
        }),
      }
      const options = { model, runtime, threadId: threadOf('approval-stop'), tools }
      const reader = createAgent(options)
      try {
        await createAgent(options).send('go')
        expect(await reader.status()).toMatchObject({ status: 'awaiting-approval', callId: 'c1' })
        expect((await reader.stop()).status).toBe(EAgentStatus.Cancelled)
        const other = createAgent(options)
        await expect(
          other.respondToApproval({ callId: 'c1', approved: true }),
        ).rejects.toBeInstanceOf(SdkApprovalError)
        expect((await other.resume()).status).toBe(ETurnStatus.Idle)
        expect((await other.stop()).status).toBe(EAgentStatus.Cancelled)
        expect((await other.send('new prompt')).text).toBe('fresh')
        expect(effects).toEqual([])
      } finally {
        await runtime.close()
      }
    })

    test('a foreign lease rejects control operations without modifying the log', async () => {
      const runtime = backend.make()
      const threadId = threadOf('live-owner')
      const agent = createAgent({ runtime, threadId, model: new ScriptedModel([]) })
      const owner = await runtime.claim(threadId)
      try {
        await expect(agent.stop()).rejects.toBeInstanceOf(RuntimeBusyError)
        await expect(agent.pause()).rejects.toBeInstanceOf(RuntimeBusyError)
        expect((await agent.status()).status).toBe(EAgentStatus.Running)
        expect(await agent.history()).toEqual([])
        await owner.renew()
      } finally {
        await owner.release()
        await runtime.close()
      }
    })

    test('cancels queued work without resolving the model and allows a new prompt', async () => {
      const runtime = backend.make()
      const model = new ScriptedModel([{ text: 'ok' }])
      const agent = createAgent({ model, runtime, threadId: threadOf('queue') })
      try {
        await agent.enqueue('never')
        expect(await agent.stop()).toMatchObject({ status: 'cancelled', pendingInputs: 0 })
        expect((await agent.resume()).status).toBe(ETurnStatus.Idle)
        expect(model.requests).toHaveLength(0)
        expect((await agent.send('new')).text).toBe('ok')
        expect(JSON.stringify(model.requests[0]?.assembled.messages)).not.toContain('never')
      } finally {
        await runtime.close()
      }
    })

    test('stop and pause are distinct even before the first step', async () => {
      const runtime = backend.make()
      const model = new ScriptedModel([{ text: 'ok' }])
      const options = { model, runtime, threadId: threadOf('early') }
      const agent = createAgent(options)
      try {
        const first = agent.send('hello')
        expect((await agent.pause()).status).toBe(EAgentStatus.Paused)
        expect((await first).status).toBe(ETurnStatus.HandoffPaused)
        expect(model.requests).toHaveLength(0)
        expect((await createAgent(options).status()).status).toBe(EAgentStatus.Paused)
        expect((await createAgent(options).resume()).text).toBe('ok')
        const second = agent.send('never')
        expect((await agent.stop()).status).toBe(EAgentStatus.Cancelled)
        expect((await second).status).toBe(ETurnStatus.Interrupted)
        expect((await agent.resume()).status).toBe(ETurnStatus.Idle)
        expect(model.requests).toHaveLength(1)
      } finally {
        await runtime.close()
      }
    })
  })
}

lifecycle(sqliteBackend)
const pool = postgresPool()
if (pool) {
  afterAll(async () => {
    await pool.end()
  })
  lifecycle(postgresBackend(pool))
}

test('a rejected final result is failed, not completed', async () => {
  const runtime = sqliteRuntime(':memory:')
  const model = new ScriptedModel([{ text: 'not JSON' }])
  const agent = createAgent({
    model,
    runtime,
    output: z.object({ ok: z.boolean() }),
    outputRetries: 0,
  })
  try {
    await expect(agent.send('hi')).rejects.toBeInstanceOf(SdkOutputError)
    expect((await createAgent({ model, runtime }).status()).status).toBe(EAgentStatus.Failed)
  } finally {
    await runtime.close()
  }
})

test('a spent budget that still owes an answer is paused with its reason', async () => {
  const runtime = sqliteRuntime(':memory:')
  const model = new ScriptedModel([
    { calls: [{ callId: 'c1', name: 'read', input: {} }] },
    { text: 'continued' },
  ])
  const tools = { read: tool({ inputSchema: z.object({}), execute: async () => 'ok' }) }
  const agent = createAgent({ model, runtime, tools, maxSteps: 1 })
  try {
    await agent.send('go')
    const other = createAgent({ model, runtime, tools, maxSteps: 2 })
    expect(await other.status()).toMatchObject({ status: 'paused', stopReason: 'max-steps' })
    expect((await other.resume()).text).toBe('continued')
    expect((await agent.status()).status).toBe(EAgentStatus.Completed)
  } finally {
    await runtime.close()
  }
})
