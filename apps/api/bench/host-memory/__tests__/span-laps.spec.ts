import { describe, expect, it } from 'bun:test'

import { stepLapsOf } from '../span-laps'

const line = (data: Record<string, unknown>): string =>
  JSON.stringify({ message: 'span ended', data })

describe('stepLapsOf', () => {
  it('collects the laps of each first step with the hooks and the request build around it', () => {
    const laps = stepLapsOf([
      JSON.stringify({
        message: 'loaded the model context',
        data: { loadMs: 80, readMs: 50, path: 'x' },
      }),
      line({ span: 'turn', startedAt: 99, ms: 900, turnWaitMs: 12 }),
      line({ span: 'turn.hooks', startedAt: 100, ms: 20 }),
      line({
        span: 'hook',
        parent: 'turn.hooks',
        hook: 'plugin-resources',
        startedAt: 101,
        ms: 15,
      }),
      line({
        span: 'context.prepare',
        step: 0,
        startedAt: 130,
        ms: 50,
        readMs: 30,
        'rule.compactedHistoryMs': 4,
      }),
      line({
        span: 'hook',
        parent: 'context.prepare',
        hook: 'memory-index',
        startedAt: 160,
        ms: 3,
      }),
      line({ span: 'model.call', startedAt: 181, ms: 900, requestHashesMs: 7 }),
      line({ span: 'context.prepare', step: 1, startedAt: 1100, ms: 99, readMs: 99 }),
      line({
        span: 'hook',
        parent: 'context.prepare',
        hook: 'memory-index',
        startedAt: 1110,
        ms: 9,
      }),
      'not json',
    ])

    expect(laps).toEqual([
      {
        'contextLoad.load': 80,
        'contextLoad.read': 50,
        'turn.turnWait': 12,
        'turnHooks.total': 20,
        'turnHook.plugin-resources': 15,
        'prepare.total': 50,
        'prepare.read': 30,
        'prepare.rule.compactedHistory': 4,
        'beforeStep.memory-index': 3,
        'model.requestHashes': 7,
      },
    ])
  })
})
