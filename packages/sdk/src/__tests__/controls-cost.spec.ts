import { describe, expect, test } from 'bun:test'

import { ECompactionAnchor } from '@dltech/atlas-core'

import { SdkCostUnknownError } from '../controls'

import {
  called,
  completed,
  control,
  envelope,
  interrupted,
  resume,
  said,
  settled,
  start,
  toolSaid,
  userSaid,
  wrapped,
} from './controls-limits-fixture'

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
    expect(turn.stopped).toBe(true)
    expect(controller.signal.aborted).toBe(true)
    expect((await turn.finish(interrupted(run))).stopReason).toBe('max-cost')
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
