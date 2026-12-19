import { describe, expect, test } from 'bun:test'

import { TurnControls } from '../controls'

import {
  called,
  completed,
  control,
  resume,
  said,
  settled,
  start,
  toolSaid,
  userSaid,
  wrapped,
} from './controls-limits-fixture'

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
