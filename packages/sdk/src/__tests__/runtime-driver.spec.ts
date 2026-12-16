import { describe, expect, test } from 'bun:test'
import { tool } from 'ai'
import { z } from 'zod'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { createAgent, ETurnStatus, inMemoryStore, RuntimeBusyError, sqliteRuntime } from '../index'

describe('embedded runtime', () => {
  test('an operator stop after a tool result survives restarting the agent', async () => {
    const runtime = sqliteRuntime(':memory:')
    try {
      const model = new ScriptedModel([
        { calls: [{ callId: 'c1', name: 'echo', input: {} }] },
        { text: 'fresh turn' },
      ])
      const agent = createAgent({
        runtime,
        model,
        tools: { echo: tool({ inputSchema: z.object({}), execute: async () => 'ok' }) },
      })
      agent.on('event', ({ event }) => {
        if (event.type === 'tool-result') agent.interrupt()
      })
      expect((await agent.send('go')).status).toBe(ETurnStatus.Interrupted)
      const restarted = createAgent({ runtime, model })
      expect((await restarted.resume()).status).toBe(ETurnStatus.Idle)
      expect(model.requests).toHaveLength(1)
      expect((await restarted.send('start again')).text).toBe('fresh turn')
    } finally {
      await runtime.close()
    }
  })

  for (const newPrompt of [true, false]) {
    test(`a stopped thread continues with ${newPrompt ? 'a new prompt' : 'a raised step limit'}`, async () => {
      const runtime = sqliteRuntime(':memory:')
      try {
        const model = new ScriptedModel([
          { calls: [{ callId: 'c1', name: 'echo', input: {} }] },
          { text: 'continued' },
        ])
        const tools = { echo: tool({ inputSchema: z.object({}), execute: async () => 'ok' }) }
        const options = { runtime, model, tools, maxSteps: 1 }
        expect((await createAgent(options).send('go')).stopReason).toBe('max-steps')
        await createAgent(options).resume()
        expect(model.requests).toHaveLength(1)
        const restarted = createAgent({ ...options, maxSteps: newPrompt ? 1 : 2 })
        if (newPrompt) await restarted.enqueue('fresh message')
        expect((await restarted.resume()).text).toBe('continued')
        expect(model.requests).toHaveLength(2)
        if (newPrompt)
          expect(JSON.stringify(model.requests[1]?.assembled)).toContain('fresh message')
        expect((await restarted.resume()).status).toBe(ETurnStatus.Idle)
        const prompts = (await restarted.history()).filter((event) => event.type === 'user-said')
        expect(prompts).toHaveLength(newPrompt ? 2 : 1)
      } finally {
        await runtime.close()
      }
    })
  }

  test('a send during budget cancellation starts a new turn', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'echo', input: {} }] },
      { text: 'fresh reply' },
    ])
    const agent = createAgent({
      model,
      maxSteps: 1,
      tools: { echo: tool({ inputSchema: z.object({}), execute: async () => 'ok' }) },
    })
    let next: ReturnType<typeof agent.send> | undefined
    agent.on('event', ({ event }) => {
      if (event.type === 'tool-result') next = agent.send('next')
    })
    expect((await agent.send('go')).stopReason).toBe('max-steps')
    expect((await next)?.text).toBe('fresh reply')
  })

  test('a store and a durable runtime cannot disagree on ownership', () => {
    expect(() =>
      createAgent({
        runtime: sqliteRuntime(':memory:'),
        store: inMemoryStore(),
        model: new ScriptedModel([]),
      }),
    ).toThrow('either runtime or store')
  })

  for (const durable of [true, false]) {
    test(`sends in the same tick keep their order (durable: ${durable})`, async () => {
      const runtime = durable ? sqliteRuntime(':memory:') : undefined
      try {
        const model = new ScriptedModel([{ text: 'done' }])
        const agent = createAgent({ model, runtime })
        const first = agent.send('first')
        const second = agent.send('second')
        expect(await second).toEqual(await first)
        const rows = await agent.history()
        expect(rows.flatMap((row) => (row.type === 'user-said' ? [row.text] : []))).toEqual([
          'first',
          'second',
        ])
        expect((await agent.resume()).status).toBe(ETurnStatus.Idle)
        expect(model.requests).toHaveLength(1)
      } finally {
        await runtime?.close()
      }
    })
  }

  test('a competing writer cannot start a second run; external inputs can still be posted', async () => {
    const runtime = sqliteRuntime(':memory:')
    const reader = createAgent({ runtime, model: new ScriptedModel([]) })
    const model = new ScriptedModel([{ text: 'done' }])
    const writer = createAgent({ runtime, model })
    try {
      const lease = await runtime.claim('main')
      expect(await reader.history()).toEqual([])
      await expect(writer.send('not admitted')).rejects.toBeInstanceOf(RuntimeBusyError)
      expect(model.requests).toHaveLength(0)
      await reader.enqueue('hello')
      await lease.release()
      expect((await writer.resume()).text).toBe('done')
      expect(await reader.lastText()).toBe('done')
      expect((await reader.resume()).status).toBe(ETurnStatus.Idle)
      const rows = await reader.history()
      expect(rows.flatMap((row) => (row.type === 'user-said' ? [row.text] : []))).toEqual(['hello'])
    } finally {
      await runtime.close()
    }
  })

  test('a durable steer is consumed with its log entry, never on a later resume', async () => {
    const runtime = sqliteRuntime(':memory:')
    try {
      const model = new ScriptedModel([{ text: 'one', streamMs: 50 }, { text: 'two' }])
      const agent = createAgent({ runtime, model })
      let extra: ReturnType<typeof agent.send> | undefined
      agent.on('step-start', () => {
        extra ??= agent.send('extra')
      })
      const result = await agent.send('one')
      expect(await extra).toEqual(result)
      expect((await agent.resume()).status).toBe(ETurnStatus.Idle)
      const rows = await agent.history()
      expect(rows.flatMap((row) => (row.type === 'user-said' ? [row.text] : []))).toEqual([
        'one',
        'extra',
      ])
    } finally {
      await runtime.close()
    }
  })
})
