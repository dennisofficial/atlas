import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EFinishReason,
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  type Event,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { SdkOutputError, TurnControls, type ControlOptions, type ControlResult } from '../controls'
import { createAgent, type AgentEvent } from '../index'

const emptySchema = z.object({}).strict()
const threadId = toThreadId('thd_test')
const at = '2026-01-01T00:00:00.000Z'

const envelope = (seq: number, runId: string) => ({
  id: toEventId(`evt_${seq}`),
  seq,
  threadId,
  runId: toRunId(runId),
  depth: 0,
  at,
})

const usage = (costUsd: number) => ({ inputTokens: 10, outputTokens: 5, costUsd })

const toolSaid = (args: { seq: number; runId: string; costUsd?: number }): Event => ({
  ...envelope(args.seq, args.runId),
  type: 'assistant-said',
  parts: [],
  finish: EFinishReason.ToolCalls,
  ...(args.costUsd === undefined ? {} : { usage: usage(args.costUsd) }),
})

const called = (seq: number, runId: string, callId: string): Event => ({
  ...envelope(seq, runId),
  type: 'tool-called',
  callId: toCallId(callId),
  name: 'echo',
  input: {},
  ordinal: 0,
})

const settled = (seq: number, runId: string, callId: string): Event => ({
  ...envelope(seq, runId),
  type: 'tool-result',
  callId: toCallId(callId),
  name: 'echo',
  output: 'ok',
})

const userSaid = (seq: number, runId: string, text: string): Event => ({
  ...envelope(seq, runId),
  type: 'user-said',
  text,
})

const said = (args: { seq: number; runId: string; text: string; costUsd?: number }): Event => ({
  ...envelope(args.seq, args.runId),
  type: 'assistant-said',
  parts: [{ type: 'text', text: args.text }],
  ...(args.costUsd === undefined ? {} : { usage: usage(args.costUsd) }),
})

const wrapped = (event: Event): AgentEvent => ({ type: 'event', event })

const interrupted = (runId: string): ControlResult => ({
  status: ETurnStatus.Interrupted,
  runId: toRunId(runId),
  committed: true,
  text: undefined,
})

const control = (options: ControlOptions) => {
  const turn = new TurnControls(options)
  const controller = new AbortController()
  turn.begin({ controller, events: [], resume: false })
  return { turn, controller }
}

describe('turn controls: timeout', () => {
  test('timeoutMs aborts the turn under the caller', async () => {
    const { turn, controller } = control({ timeoutMs: 5 })
    await Bun.sleep(25)
    expect(controller.signal.aborted).toBe(true)
    expect((await turn.finish(interrupted('run_h'))).stopReason).toBe('timeout')
    turn.end()
  })
})

describe('turn controls: stopWhen', () => {
  test('it sees the running totals and stops at the boundary', () => {
    const seen: { steps: number; costUsd: number | undefined }[] = []
    const { turn, controller } = control({
      stopWhen: (state) => {
        seen.push({ steps: state.steps, costUsd: state.costUsd })
        return state.steps >= 2
      },
    })
    const run = 'run_i'
    turn.observe(wrapped(toolSaid({ seq: 1, runId: run, costUsd: 0.2 })))
    turn.observe(wrapped(called(2, run, 'c1')))
    turn.observe(wrapped(settled(3, run, 'c1')))
    expect(controller.signal.aborted).toBe(false)
    turn.observe(wrapped(toolSaid({ seq: 4, runId: run, costUsd: 0.2 })))
    turn.observe(wrapped(called(5, run, 'c2')))
    turn.observe(wrapped(settled(6, run, 'c2')))
    expect(controller.signal.aborted).toBe(true)
    expect(seen.at(-1)).toEqual({ steps: 2, costUsd: 0.4 })
  })

  test('it runs at step boundaries, not on every event', () => {
    let calls = 0
    const { turn } = control({
      stopWhen: () => {
        calls += 1
        return false
      },
    })
    const run = 'run_o'
    expect(calls).toBe(1)
    turn.observe(wrapped(toolSaid({ seq: 1, runId: run, costUsd: 0.1 })))
    turn.observe(wrapped(called(2, run, 'c1')))
    turn.observe(wrapped(called(3, run, 'c2')))
    turn.observe(wrapped(settled(4, run, 'c1')))
    expect(calls).toBe(2)
    turn.observe(wrapped(settled(5, run, 'c2')))
    expect(calls).toBe(3)
  })
})

describe('turn controls: operator abort', () => {
  test('an abort the operator made is left as it is', async () => {
    const { turn, controller } = control({ maxSteps: 1 })
    controller.abort('operator')
    turn.observe(wrapped(toolSaid({ seq: 1, runId: 'run_j' })))
    turn.observe(wrapped(called(2, 'run_j', 'c1')))
    turn.observe(wrapped(settled(3, 'run_j', 'c1')))
    expect((await turn.finish(interrupted('run_j'))).stopReason).toBeUndefined()
  })
})

class EchoTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'echo'
  readonly description = 'echo'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({}).strict()
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(_args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    return { ok: true, output: 'echoed', modelText: 'echoed' }
  }
}

describe('turn controls: through createAgent', () => {
  test('a scripted finish call lands as typed output', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'echo', input: {} }] },
      { calls: [{ callId: 'c2', name: 'final_answer', input: { answer: 'echoed twice' } }] },
    ])
    const agent = createAgent({
      model,
      tools: [new EchoTool()],
      output: z.object({ answer: z.string() }),
      maxSteps: 4,
    })

    const result = await agent.send('go')

    expect(result.status).toBe(ETurnStatus.Completed)
    expect(result.output).toEqual({ answer: 'echoed twice' })
    expect(result.stopReason).toBeUndefined()
  })

  test('maxSteps stops the turn before the next model step', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'echo', input: {} }] },
      { text: 'a second step that the limit must prevent' },
    ])
    const agent = createAgent({ model, tools: [new EchoTool()], maxSteps: 1 })

    const result = await agent.send('go')

    expect(model.requests.length).toBe(1)
    expect(result.stopReason).toBe('max-steps')
    expect(result.text).toBeUndefined()
  })

  test('a new prompt gets a new budget after a tool step hits the limit', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'echo', input: {} }] },
      { text: 'next turn' },
    ])
    const agent = createAgent({ model, tools: [new EchoTool()], maxSteps: 1 })
    expect((await agent.send('go')).stopReason).toBe('max-steps')
    await agent.resume()
    expect(model.requests).toHaveLength(1)
    expect((await agent.send('next')).text).toBe('next turn')
  })

  test('a steer sent as the assistant reply persists never reaches a second model call', async () => {
    const model = new ScriptedModel([
      { text: 'the first and only step' },
      { text: 'a second step the limit must prevent' },
    ])
    const agent = createAgent({ model, maxSteps: 1 })
    agent.on('event', (event) => {
      if (event.event.type !== 'assistant-said') return
      void agent.send('follow-up')
    })

    const result = await agent.send('go')

    expect(model.requests.length).toBe(1)
    expect(result.stopReason).toBe('max-steps')
    const said = (await agent.history()).filter((event) => event.type === 'assistant-said')
    expect(said).toHaveLength(1)
  })

  test('a steer cannot buy a step that stopWhen already ended', async () => {
    const model = new ScriptedModel([{ text: 'stopped here' }, { text: 'unreached' }])
    const agent = createAgent({ model, stopWhen: (state) => state.steps >= 1 })
    agent.on('event', (event) => {
      if (event.event.type !== 'assistant-said') return
      void agent.send('follow-up')
    })

    const result = await agent.send('go')

    expect(model.requests.length).toBe(1)
    expect(result.stopReason).toBe('stop-when')
  })

  test('a turn that never calls final_answer fails after its retries', async () => {
    const model = new ScriptedModel([
      { text: 'not json at all' },
      { text: 'still nothing' },
      { text: 'still nothing' },
      { text: 'still nothing' },
    ])
    const agent = createAgent({ model, output: z.object({ answer: z.string() }) })

    await expect(agent.send('go')).rejects.toThrow(SdkOutputError)
    expect(model.requests.length).toBe(4)
  })

  test('an invalid limit fails when the agent is built', () => {
    const model = new ScriptedModel([{ text: 'hi' }])
    expect(() => createAgent({ model, maxCostUsd: Number.NaN })).toThrow(RangeError)
  })
})

describe('turn controls: stopped', () => {
  test('it reports a spent budget so the driver can refuse the next model call', () => {
    const { turn } = control({ maxSteps: 1 })
    expect(turn.stopped).toBe(false)
    turn.observe(wrapped(said({ seq: 1, runId: 'run_st', text: 'done' })))
    expect(turn.stopped).toBe(true)
  })

  test('a fresh turn clears it', () => {
    const { turn } = control({ maxSteps: 1 })
    turn.observe(wrapped(said({ seq: 1, runId: 'run_su', text: 'done' })))
    expect(turn.stopped).toBe(true)
    turn.begin({ controller: new AbortController(), events: [], resume: false })
    expect(turn.stopped).toBe(false)
  })

  test('a steer after a step stop aborts instead of buying another step', () => {
    const { turn, controller } = control({ maxSteps: 1 })
    turn.observe(wrapped(said({ seq: 1, runId: 'run_sv', text: 'done' })))
    expect(controller.signal.aborted).toBe(false)
    turn.observe(wrapped(userSaid(2, 'run_sv', 'follow-up')))
    expect(controller.signal.aborted).toBe(true)
  })

  test('a steer after a cost stop aborts too', () => {
    const { turn, controller } = control({ maxCostUsd: 0.5 })
    turn.observe(wrapped(said({ seq: 1, runId: 'run_sw', text: 'done', costUsd: 0.6 })))
    expect(controller.signal.aborted).toBe(false)
    turn.observe(wrapped(userSaid(2, 'run_sw', 'follow-up')))
    expect(controller.signal.aborted).toBe(true)
  })
})
