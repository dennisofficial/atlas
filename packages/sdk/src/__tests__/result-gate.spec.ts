import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { toCallId, toEventId, toRunId, toThreadId, type Event } from '@dltech/atlas-core'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent } from '../index'
import { FINAL_ANSWER_TOOL_NAME, ResultGate, SdkOutputError, outputOfEvents } from '../controls'

const threadId = toThreadId('thd_result')
const at = '2026-01-01T00:00:00.000Z'

const envelope = (seq: number) => ({
  id: toEventId(`evt_${seq}`),
  seq,
  threadId,
  runId: toRunId('run_1'),
  depth: 0,
  at,
})

const prompted = (seq: number): Event => ({ ...envelope(seq), type: 'user-said', text: 'go' })

const answer = (seq: number, value: unknown): Event => ({
  ...envelope(seq),
  type: 'tool-result',
  callId: toCallId(`call_${seq}`),
  name: FINAL_ANSWER_TOOL_NAME,
  output: value,
})

const failed = (seq: number): Event => ({
  ...envelope(seq),
  type: 'tool-result',
  callId: toCallId(`call_${seq}`),
  name: FINAL_ANSWER_TOOL_NAME,
  error: { message: 'invalid input' },
})

const shape = z.object({ answer: z.number() })
const gateOf = (retries = 2) => new ResultGate({ schema: shape, retries })

describe('the finish call holds the turn result', () => {
  test('a recorded answer is the typed output', () => {
    expect(
      outputOfEvents({ events: [prompted(1), answer(2, { answer: 42 })], schema: shape }),
    ).toEqual({ ok: true, output: { answer: 42 } })
  })

  test('an answer before the last prompt does not count', () => {
    const result = outputOfEvents({
      events: [prompted(1), answer(2, { answer: 42 }), prompted(3)],
      schema: shape,
    })
    expect(result.ok).toBe(false)
  })

  test('a failed call is not an answer', () => {
    const result = outputOfEvents({ events: [prompted(1), failed(2)], schema: shape })
    expect(result.ok).toBe(false)
  })

  test('a value that no longer matches the shape is refused', () => {
    const result = outputOfEvents({
      events: [prompted(1), answer(2, { answer: 'x' })],
      schema: shape,
    })
    expect(result).toMatchObject({ ok: false })
  })
})

describe('the result gate', () => {
  test('its prompt names the tool it added', () => {
    const prompt = gateOf().prompt(undefined)
    expect(prompt).toContain(FINAL_ANSWER_TOOL_NAME)
    expect(gateOf().prompt('be brief').startsWith('be brief')).toBe(true)
  })

  test('it asks again, with the reason, until its retries are spent', () => {
    const gate = gateOf(2)
    const events = [prompted(1), failed(2)]
    expect(gate.followUp(events)?.[0]).toMatchObject({ type: 'nudge' })
    expect(gate.followUp(events)?.[0]).toMatchObject({ type: 'nudge' })
    expect(gate.followUp(events)).toBeUndefined()
  })

  test('a valid answer needs no follow-up', () => {
    const gate = gateOf()
    expect(gate.followUp([prompted(1), answer(2, { answer: 1 })])).toBeUndefined()
  })

  test('the output is the recorded answer or a typed error', () => {
    const gate = gateOf()
    expect(gate.output([prompted(1), answer(2, { answer: 7 })])).toEqual({ answer: 7 })
    expect(() => gate.output([prompted(1)])).toThrow(SdkOutputError)
  })
})

describe('typed output through createAgent', () => {
  const answerTool = (): z.ZodType<{ answer: number }> => shape

  test('the model repairs an invalid call before the turn ends', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 'x' } }] },
      { calls: [{ callId: 'c2', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 18 } }] },
    ])
    const agent = createAgent({ model, output: answerTool() })

    const result = await agent.send('go')

    expect(result.status).toBe(ETurnStatus.Completed)
    expect(result.output).toEqual({ answer: 18 })
    expect(model.requests).toHaveLength(2)
  })

  test('a turn that ends without the call is asked again, then fails', async () => {
    const model = new ScriptedModel([{ text: 'done' }, { text: 'still done' }])
    const agent = createAgent({ model, output: answerTool(), outputRetries: 1 })

    await expect(agent.send('go')).rejects.toBeInstanceOf(SdkOutputError)
    expect(model.requests).toHaveLength(2)
  })

  test('a finish call never waits for approval', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'write', input: {} }] },
      { calls: [{ callId: 'c2', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 3 } }] },
    ])
    const agent = createAgent({
      model,
      output: answerTool(),
      tools: { write: tool({ inputSchema: z.object({}), execute: async () => 'ok' }) },
      toolApproval: true,
    })

    const paused = await agent.send('go')
    expect(paused.status).toBe(ETurnStatus.Paused)
    if (paused.status !== ETurnStatus.Paused) throw new Error('expected a paused turn')

    const finished = await agent.respondToApproval({ callId: paused.callId, approved: true })
    expect(finished.output).toEqual({ answer: 3 })
  })

  test('a validator rejection reaches the model and the next call may pass', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 1 } }] },
      { calls: [{ callId: 'c2', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 2 } }] },
    ])
    const agent = createAgent({
      model,
      output: answerTool(),
      outputValidate: (value) => (value.answer < 2 ? 'answer must be at least 2' : undefined),
    })

    const result = await agent.send('go')

    expect(result.output).toEqual({ answer: 2 })
    const frames = JSON.stringify(model.requests[1]?.assembled)
    expect(frames).toContain('answer must be at least 2')
  })

  test('a rejected finish call spends the retry budget and then fails', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 1 } }] },
      { calls: [{ callId: 'c2', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 2 } }] },
      { calls: [{ callId: 'c3', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 3 } }] },
    ])
    const agent = createAgent({
      model,
      output: answerTool(),
      outputRetries: 1,
      outputValidate: (value) => (value.answer < 3 ? 'answer must be at least 3' : undefined),
    })

    await expect(agent.send('go')).rejects.toBeInstanceOf(SdkOutputError)
    expect(model.requests).toHaveLength(2)
  })

  test('the error names the last rejection, not a missing call', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 1 } }] },
      { calls: [{ callId: 'c2', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 2 } }] },
    ])
    const agent = createAgent({
      model,
      output: answerTool(),
      outputRetries: 1,
      outputValidate: () => 'still zero',
    })

    const error = await agent.send('go').catch((failure: unknown) => failure)

    expect(error).toBeInstanceOf(SdkOutputError)
    const issues = (error as SdkOutputError).issues
    expect(issues.join(' ')).toContain('still zero')
    expect(issues.join(' ')).not.toContain('without calling')
    expect((error as SdkOutputError).message).toContain('still zero')
  })

  test('a valid finish call on the last allowed step still returns its output', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 9 } }] },
      { text: 'a step the limit must prevent' },
    ])
    const agent = createAgent({ model, output: answerTool(), maxSteps: 1 })

    const result = await agent.send('go')

    expect(model.requests).toHaveLength(1)
    expect(result.status).toBe(ETurnStatus.Completed)
    expect(result.output).toEqual({ answer: 9 })
  })

  test('no output option adds no tool', async () => {
    const model = new ScriptedModel([{ text: 'plain' }])
    const agent = createAgent({ model })

    await agent.send('go')

    const declared = model.requests[0]?.tools.map((entry) => entry.name) ?? []
    expect(declared).not.toContain(FINAL_ANSWER_TOOL_NAME)
  })

  test('a transforming output schema runs once, at the tool boundary', async () => {
    const runs: string[] = []
    const transformed = z.object({
      answer: z.string().transform((value) => {
        runs.push(value)
        return `${value}!`
      }),
    })
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: FINAL_ANSWER_TOOL_NAME, input: { answer: 'hi' } }] },
    ])
    const agent = createAgent({ model, output: transformed })

    const result = await agent.send('go')

    expect(result.output).toEqual({ answer: 'hi!' })
    expect(runs).toEqual(['hi'])
  })

  test('a transforming output schema may change the type', async () => {
    const transformed = z.object({ count: z.string().transform((value) => Number(value)) })
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: FINAL_ANSWER_TOOL_NAME, input: { count: '5' } }] },
    ])
    const agent = createAgent({ model, output: transformed })

    const result = await agent.send('go')

    expect(result.output).toEqual({ count: 5 })
  })
})
