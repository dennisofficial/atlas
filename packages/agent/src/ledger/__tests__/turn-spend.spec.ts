import { describe, expect, it } from 'bun:test'

import { toRunId, toThreadId } from '@dltech/atlas-core'

import { openTurnSpend } from '../record-turn-spend'
import type { TurnSpend } from '../turn-ledger.port'

const THREAD = toThreadId('thread-1')
const RUN = toRunId('run-1')

const rowsOf = () => {
  const rows: TurnSpend[] = []
  const clock = { now: () => '2026-01-01T00:00:00.000Z' }
  const spend = openTurnSpend({
    ledger: {
      record: async (row) => {
        rows.push(row)
      },
      forThread: async () => rows,
      forThreadTree: async () => ({ own: rows, delegated: [] }),
    },
    clock,
    model: { id: 'gateway', modelId: 'anthropic/claude-opus-4.5' },
  })
  return { rows, spend }
}

const usage = { inputTokens: 10, outputTokens: 2 }

describe('the gateway charge on a turn row', () => {
  it('sums the charge each step reported', async () => {
    const { rows, spend } = rowsOf()

    spend.countStep(usage, 0.0012)
    spend.countStep(usage, 0.0034)
    await spend.settle({ threadId: THREAD, runId: RUN, status: 'completed' })

    expect(rows[0]?.billedUsd).toBeCloseTo(0.0046)
  })

  it('is left off when a step that reported usage has no charge', async () => {
    const { rows, spend } = rowsOf()

    spend.countStep(usage, 0.0012)
    spend.countStep(usage)
    await spend.settle({ threadId: THREAD, runId: RUN, status: 'completed' })

    expect(rows[0]).not.toHaveProperty('billedUsd')
  })

  it('is left off a turn that reported no usage', async () => {
    const { rows, spend } = rowsOf()

    spend.countStep(undefined, 0.0012)
    await spend.settle({ threadId: THREAD, runId: RUN, status: 'completed' })

    expect(rows[0]).not.toHaveProperty('billedUsd')
  })
})
