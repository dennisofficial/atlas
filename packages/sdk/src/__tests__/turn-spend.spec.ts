import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent, SdkCostUnknownError, SdkModelTimeoutError, SdkOutputError } from '../index'
import { answerSchema, blocked, expectUsage, HangModel, until, usage } from './turn-end-fixture'

describe('spend on every outcome', () => {
  test('an output error carries the turn spend', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'not a result', usage }]),
      output: answerSchema,
      outputRetries: 0,
      analytics: false,
    })

    const error = await agent.send('go').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(SdkOutputError)
    expectUsage((error as SdkOutputError).spend)
  })

  test('a cost error carries the turn spend', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'done', usage }]),
      maxCostUsd: 0.001,
      analytics: false,
    })

    const error = await agent.send('go').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(SdkCostUnknownError)
    expectUsage((error as SdkCostUnknownError).spend)
  })

  test('a model timeout error carries the turn spend', async () => {
    const agent = createAgent({ model: new HangModel(), modelTimeoutMs: 10, analytics: false })

    const error = await agent.send('go').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(SdkModelTimeoutError)
    expect((error as SdkModelTimeoutError).spend).toBeDefined()
  })

  test('an interrupted turn reports the spend of the runs it finished', async () => {
    const model = new ScriptedModel(
      [
        { calls: [{ callId: 'c1', name: 'final_answer', input: { ok: false } }], usage },
        { text: 'never reaches the store', gateFile: 'block.txt' },
      ],
      { id: 'scripted', modelId: 'scripted-1' },
      () => false,
    )
    const agent = createAgent({
      model,
      output: answerSchema,
      outputValidate: (value) => (value.ok ? undefined : 'ok must be true'),
      outputRetries: 2,
      analytics: false,
    })

    const sending = agent.send('go')
    await until(() => model.requests.length === 2)
    agent.interrupt()
    const result = await sending

    expect(result.status).toBe(ETurnStatus.Interrupted)
    expectUsage(result.spend)
  })

  test('a stopped turn with no model call reports no spend', async () => {
    const model = blocked()
    const agent = createAgent({ model, analytics: false })

    const sending = agent.send('go')
    await until(() => model.requests.length === 1)
    await agent.stop()
    const result = await sending

    expect(result.status).toBe(ETurnStatus.Interrupted)
    expect(result.spend).toBeUndefined()
  })

  test('a completed turn sums every run of the turn', async () => {
    const agent = createAgent({
      model: new ScriptedModel([
        { text: 'no result yet', usage },
        { calls: [{ callId: 'c1', name: 'final_answer', input: { ok: true } }], usage },
      ]),
      output: answerSchema,
      outputRetries: 1,
      analytics: false,
    })

    const result = await agent.send('go')

    expect(result.spend).toMatchObject({
      steps: 2,
      inputTokens: usage.inputTokens * 2,
      outputTokens: usage.outputTokens * 2,
    })
  })
})
