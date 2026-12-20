import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { z } from 'zod'

import {
  createAgent,
  liveEvents,
  SdkCostUnknownError,
  SdkModelTimeoutError,
  SdkOutputError,
  toUIMessageStream,
} from '../index'
import { answerSchema, blocked, drain, endsOf, HangModel, until, usage } from './turn-end-fixture'

describe('one turn-end per turn', () => {
  test('a completed turn ends once', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'done', usage }]),
      analytics: false,
    })
    const ends = endsOf(agent)

    await agent.send('go')

    expect(ends).toHaveLength(1)
    expect(ends[0]?.status).toBe(ETurnStatus.Completed)
  })

  test('an output failure ends the turn once, as failed, and ends the UI stream', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'not a result', usage }]),
      output: answerSchema,
      outputRetries: 0,
      analytics: false,
    })
    const ends = endsOf(agent)
    const streamed = toUIMessageStream(liveEvents(agent))

    const sending = agent.send('go')
    await drain(streamed)
    const error = await sending.catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(SdkOutputError)
    expect(ends).toHaveLength(1)
    expect(ends[0]).toMatchObject({
      status: ETurnStatus.Failed,
      message: (error as Error).message,
    })
  })

  test('an output retry ends the turn once, not once per run', async () => {
    const agent = createAgent({
      model: new ScriptedModel([
        { text: 'no result yet', usage },
        { calls: [{ callId: 'c1', name: 'final_answer', input: { ok: true } }], usage },
      ]),
      output: answerSchema,
      outputRetries: 1,
      analytics: false,
    })
    const ends = endsOf(agent)

    const result = await agent.send('go')

    expect(result.output).toEqual({ ok: true })
    expect(ends).toHaveLength(1)
  })

  test('an unknown-cost stop ends the turn once', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'done', usage }]),
      maxCostUsd: 0.001,
      analytics: false,
    })
    const ends = endsOf(agent)

    await expect(agent.send('go')).rejects.toBeInstanceOf(SdkCostUnknownError)

    expect(ends).toHaveLength(1)
  })

  test('a model timeout ends the turn once', async () => {
    const agent = createAgent({ model: new HangModel(), modelTimeoutMs: 10, analytics: false })
    const ends = endsOf(agent)

    await expect(agent.send('go')).rejects.toBeInstanceOf(SdkModelTimeoutError)

    expect(ends).toHaveLength(1)
    expect(ends[0]?.status).toBe(ETurnStatus.Failed)
  })

  test('a tool timeout does not stop the turn from ending once', async () => {
    const agent = createAgent({
      model: new ScriptedModel([
        { calls: [{ callId: 'c1', name: 'slow', input: {} }], usage },
        { text: 'after the timeout', usage },
      ]),
      tools: {
        slow: tool({
          inputSchema: z.object({}),
          execute: async () => {
            await Bun.sleep(200)
            return 'late'
          },
        }),
      },
      toolTimeoutMs: 5,
      analytics: false,
    })
    const ends = endsOf(agent)

    await agent.send('go')

    expect(ends).toHaveLength(1)
  })

  test('an interrupt ends the turn once', async () => {
    const model = blocked()
    const agent = createAgent({ model, analytics: false })
    const ends = endsOf(agent)

    const sending = agent.send('go')
    await until(() => model.requests.length === 1)
    agent.interrupt()

    const result = await sending

    expect(result.status).toBe(ETurnStatus.Interrupted)
    expect(ends).toHaveLength(1)
    expect(ends[0]?.status).toBe(ETurnStatus.Interrupted)
  })

  test('a stop ends the turn once', async () => {
    const model = blocked()
    const agent = createAgent({ model, analytics: false })
    const ends = endsOf(agent)

    const sending = agent.send('go')
    await until(() => model.requests.length === 1)
    await agent.stop()

    const result = await sending

    expect(result.status).toBe(ETurnStatus.Interrupted)
    expect(ends).toHaveLength(1)
  })

  test('a thrown runner error ends the turn once', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ throws: new Error('runner broke') }]),
      analytics: false,
    })
    const ends = endsOf(agent)

    await expect(agent.send('go')).rejects.toThrow('runner broke')

    expect(ends).toHaveLength(1)
    expect(ends[0]).toMatchObject({ status: ETurnStatus.Failed, message: 'runner broke' })
  })
})
