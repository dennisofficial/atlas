import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import {
  ECompactionAnchor,
  EFinishReason,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  type Event,
} from '@dltech/atlas-core'

import {
  SdkCostUnknownError,
  TurnControls,
  type ControlOptions,
  type ControlResult,
} from '../controls'
import type { AgentEvent } from '../index'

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

const usage = (costUsd?: number) => ({
  inputTokens: 10,
  outputTokens: 5,
  ...(costUsd === undefined ? {} : { costUsd }),
})

const said = (args: {
  seq: number
  runId: string
  text?: string
  finish?: EFinishReason
  costUsd?: number
  priced?: boolean
}): Event => ({
  ...envelope(args.seq, args.runId),
  type: 'assistant-said',
  parts: args.text === undefined ? [] : [{ type: 'text', text: args.text }],
  ...(args.finish === undefined ? {} : { finish: args.finish }),
  ...(args.priced === true ? {} : { usage: usage(args.costUsd) }),
})

const toolSaid = (args: { seq: number; runId: string; costUsd?: number }): Event =>
  said({ ...args, finish: EFinishReason.ToolCalls })

const called = (
  seq: number,
  runId: string,
  callId: string,
  args: { ordinal?: number; costUsd?: number } = {},
): Event => ({
  ...envelope(seq, runId),
  type: 'tool-called',
  callId: toCallId(callId),
  name: 'echo',
  input: {},
  ordinal: args.ordinal ?? 0,
  ...(args.costUsd === undefined ? {} : { usage: usage(args.costUsd) }),
})

const userSaid = (seq: number, runId: string, text = 'go'): Event => ({
  ...envelope(seq, runId),
  type: 'user-said',
  text,
})

const settled = (seq: number, runId: string, callId: string): Event => ({
  ...envelope(seq, runId),
  type: 'tool-result',
  callId: toCallId(callId),
  name: 'echo',
  output: 'ok',
})

const wrapped = (event: Event): AgentEvent => ({ type: 'event', event })

const completed = (text?: string): ControlResult => ({
  status: ETurnStatus.Completed,
  runId: toRunId('run_1'),
  text,
})

const interrupted = (runId: string): ControlResult => ({
  status: ETurnStatus.Interrupted,
  runId: toRunId(runId),
  committed: true,
  text: undefined,
})

const control = (options: ControlOptions) => {
  const turn = new TurnControls(options)
  const controller = new AbortController()
  return { turn, controller }
}

const start = (turn: TurnControls, controller: AbortController) => {
  turn.begin({ controller, events: [], resume: false })
}

const resume = (turn: TurnControls, controller: AbortController, events: readonly Event[]) => {
  turn.begin({ controller, events, resume: true })
}

describe('turn controls: options', () => {
  test('a limit that cannot be enforced is rejected at construction', () => {
    expect(() => new TurnControls({ maxSteps: 0 })).toThrow(RangeError)
    expect(() => new TurnControls({ maxSteps: 1.5 })).toThrow(RangeError)
    expect(() => new TurnControls({ maxCostUsd: Number.NaN })).toThrow(RangeError)
    expect(() => new TurnControls({ maxCostUsd: -1 })).toThrow(RangeError)
    expect(() => new TurnControls({ timeoutMs: -5 })).toThrow(RangeError)
  })
})

describe('turn controls: step limits', () => {
  test('maxSteps stops after the tools of the reached step settle', () => {
    const { turn, controller } = control({ maxSteps: 1 })
    start(turn, controller)
    const run = 'run_a'
    turn.observe(wrapped(toolSaid({ seq: 1, runId: run })))
    turn.observe(wrapped(called(2, run, 'c1')))
    turn.observe(wrapped(called(3, run, 'c2')))
    expect(controller.signal.aborted).toBe(false)
    turn.observe(wrapped(settled(4, run, 'c1')))
    expect(controller.signal.aborted).toBe(false)
    turn.observe(wrapped(settled(5, run, 'c2')))
    expect(controller.signal.aborted).toBe(true)
  })

  test('a stop at a final reply keeps the reply and never aborts', async () => {
    const { turn, controller } = control({ maxSteps: 1 })
    start(turn, controller)
    turn.observe(wrapped(said({ seq: 1, runId: 'run_b', text: 'done' })))
    expect(controller.signal.aborted).toBe(false)
    const finished = await turn.finish(completed('done'))
    expect(finished.stopReason).toBe('max-steps')
  })

  test('maxSteps counts the steps a resumed turn already spent', () => {
    const run = 'run_c'
    const events = [
      userSaid(1, run),
      toolSaid({ seq: 2, runId: run }),
      called(3, run, 'c1'),
      settled(4, run, 'c1'),
    ]
    const { turn, controller } = control({ maxSteps: 2 })
    resume(turn, controller, events)
    expect(controller.signal.aborted).toBe(false)
    turn.observe(wrapped(toolSaid({ seq: 5, runId: run })))
    turn.observe(wrapped(called(6, run, 'c9')))
    turn.observe(wrapped(settled(7, run, 'c9')))
    expect(controller.signal.aborted).toBe(true)
  })

  test('a resume seed reads the last prompt boundary, not one run id', () => {
    const events = [
      userSaid(1, 'run_old'),
      said({ seq: 2, runId: 'run_old', text: 'an earlier turn' }),
      said({ seq: 3, runId: 'run_old', text: 'more of it' }),
      userSaid(4, 'run_approval'),
      said({ seq: 5, runId: 'run_receipt', text: 'one step of this turn' }),
    ]
    const { turn, controller } = control({ maxSteps: 2 })
    resume(turn, controller, events)
    expect(controller.signal.aborted).toBe(false)
    turn.observe(wrapped(called(6, 'run_runner', 'c1')))
    turn.observe(wrapped(settled(7, 'run_runner', 'c1')))
    expect(controller.signal.aborted).toBe(true)
  })

  test('a step that only called tools counts as a step', () => {
    const { turn, controller } = control({ maxSteps: 1 })
    start(turn, controller)
    turn.observe(wrapped(called(1, 'run_t', 'c1')))
    expect(controller.signal.aborted).toBe(false)
    turn.observe(wrapped(settled(2, 'run_t', 'c1')))
    expect(controller.signal.aborted).toBe(true)
  })

  test('a reply and its tools in the same step count once', () => {
    const { turn, controller } = control({ maxSteps: 2 })
    start(turn, controller)
    const run = 'run_u'
    turn.observe(wrapped(toolSaid({ seq: 1, runId: run })))
    turn.observe(wrapped(called(2, run, 'c1', { ordinal: 0 })))
    turn.observe(wrapped(called(3, run, 'c2', { ordinal: 1 })))
    turn.observe(wrapped(settled(4, run, 'c1')))
    turn.observe(wrapped(settled(5, run, 'c2')))
    expect(controller.signal.aborted).toBe(false)
  })

  test('a resumed turn already at its limit stops before the next step', () => {
    const events = [userSaid(1, 'run_d'), said({ seq: 2, runId: 'run_d', text: 'done' })]
    const { turn, controller } = control({ maxSteps: 1 })
    resume(turn, controller, events)
    expect(controller.signal.aborted).toBe(true)
  })

  test('a resumed turn counts a tool-only step it already spent', () => {
    const run = 'run_r'
    const events = [userSaid(1, run), called(2, run, 'c1'), settled(3, run, 'c1')]
    const { turn, controller } = control({ maxSteps: 1 })
    resume(turn, controller, events)
    expect(controller.signal.aborted).toBe(true)
  })
})

describe('turn controls: cost limits', () => {
  test('a compaction summary costs against maxCostUsd without counting as a step', async () => {
    const { turn, controller } = control({ maxCostUsd: 0.01 })
    start(turn, controller)
    const run = 'run_summary'
    turn.observe(
      wrapped({
        ...envelope(1, run),
        type: 'history-compacted',
        anchor: ECompactionAnchor.Prefix,
        fromSeq: 1,
        throughSeq: 2,
        summary: 'the summary',
        replaced: 2,
        usage: { inputTokens: 100, outputTokens: 10, costUsd: 0.02 },
      }),
    )
    expect(turn.stopped).toBe(false)
    turn.observe(wrapped(toolSaid({ seq: 2, runId: run, costUsd: 0 })))
    turn.observe(wrapped(called(3, run, 'c1')))
    turn.observe(wrapped(settled(4, run, 'c1')))
    expect(controller.signal.aborted).toBe(true)
    const finished = await turn.finish(interrupted(run))
    expect(finished.stopReason).toBe('max-cost')
  })

  test('maxCostUsd adds the spend the steps report', async () => {
    const { turn, controller } = control({ maxCostUsd: 0.5 })
    start(turn, controller)
    const run = 'run_e'
    turn.observe(wrapped(toolSaid({ seq: 1, runId: run, costUsd: 0.1 })))
    turn.observe(wrapped(called(2, run, 'c1')))
    turn.observe(wrapped(settled(3, run, 'c1')))
    expect(controller.signal.aborted).toBe(false)
    turn.observe(wrapped(toolSaid({ seq: 4, runId: run, costUsd: 0.45 })))
    expect(controller.signal.aborted).toBe(false)
    turn.observe(wrapped(called(5, run, 'c2')))
    turn.observe(wrapped(settled(6, run, 'c2')))
    expect(controller.signal.aborted).toBe(true)
    expect((await turn.finish(interrupted(run))).stopReason).toBe('max-cost')
  })

  test('a step with no price fails loudly instead of inventing one', async () => {
    const { turn, controller } = control({ maxCostUsd: 1 })
    start(turn, controller)
    const run = 'run_f'
    turn.observe(wrapped(toolSaid({ seq: 1, runId: run })))
    turn.observe(wrapped(called(2, run, 'c1')))
    turn.observe(wrapped(settled(3, run, 'c1')))
    await expect(turn.finish(completed('x'))).rejects.toThrow(SdkCostUnknownError)
  })

  test('a step with no usage at all is an unknown price too', async () => {
    const { turn, controller } = control({ maxCostUsd: 1 })
    start(turn, controller)
    turn.observe(wrapped(said({ seq: 1, runId: 'run_g', text: 'hi', priced: true })))
    await expect(turn.finish(completed('hi'))).rejects.toThrow(SdkCostUnknownError)
  })

  test('a tool-only step that reports no price leaves the spend unknown', async () => {
    const { turn, controller } = control({ maxCostUsd: 1 })
    start(turn, controller)
    turn.observe(wrapped(called(1, 'run_k', 'c1')))
    turn.observe(wrapped(settled(2, 'run_k', 'c1')))
    expect(controller.signal.aborted).toBe(true)
    await expect(turn.finish(completed('x'))).rejects.toThrow(SdkCostUnknownError)
  })

  test('a resumed tool-only step that reports no price leaves the spend unknown', async () => {
    const run = 'run_s'
    const events = [userSaid(1, run), called(2, run, 'c1'), settled(3, run, 'c1')]
    const { turn, controller } = control({ maxCostUsd: 1 })
    resume(turn, controller, events)
    expect(controller.signal.aborted).toBe(true)
    await expect(turn.finish(completed('x'))).rejects.toThrow(SdkCostUnknownError)
  })

  test('the same counter measures a resumed tool-only step that reported a price', async () => {
    const run = 'run_m'
    const events = [userSaid(1, run), called(2, run, 'c1', { costUsd: 0.6 }), settled(3, run, 'c1')]
    const { turn, controller } = control({ maxCostUsd: 0.5 })
    resume(turn, controller, events)
    expect(controller.signal.aborted).toBe(true)
    expect((await turn.finish(interrupted(run))).stopReason).toBe('max-cost')
  })
})
