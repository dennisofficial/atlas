import { describe, expect, it } from 'bun:test'

import { chainEvents, toRunId, toThreadId, type RecordEvent } from '@dltech/atlas-core'
import { canonicalJson } from '@dltech/atlas-core'

import type { FixtureEventRow } from '../prod-fixture'
import { idMapOf, replaceIds, rewriteThread, tagOf, verifiedChain } from '../prod-rewrite'

const THREAD = 'f70cc1d1-32f2-4447-9bb1-0ce125600071'
const SESSION = '31822722-71ec-4737-9bb4-5fa43b2c3ed7'

const rowsOf = (): FixtureEventRow[] => {
  const events: RecordEvent[] = chainEvents({
    threadId: toThreadId(THREAD),
    runId: toRunId(`run-${SESSION}`),
    epoch: 4,
    at: '2026-11-28T18:24:02.887Z',
    bodies: [
      { type: 'user-said', text: `see ${SESSION}` },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'ok' }] },
    ],
  })
  return events.map((event) => ({
    threadId: event.threadId,
    seq: event.seq,
    id: event.id,
    epoch: event.epoch,
    type: event.type,
    runId: event.runId,
    at: event.at,
    prevHash: event.prevHash,
    hash: '',
    canonical: canonicalJson(event),
  }))
}

describe('prod session rewrite', () => {
  it('maps every uuid to a tagged one of the same shape', () => {
    const map = idMapOf({ ids: [SESSION, `brn_${THREAD}`], tag: tagOf(3) })
    expect(map.get(SESSION)).toBe('b0000003-71ec-4737-9bb4-5fa43b2c3ed7')
    expect(replaceIds({ text: `brn_${THREAD}:7`, map })).toBe(
      'brn_b0000003-32f2-4447-9bb1-0ce125600071:7',
    )
  })

  it('rechains the thread under the new ids so the chain verifies', () => {
    const map = idMapOf({ ids: [SESSION, THREAD], tag: tagOf(1) })
    const rewritten = rewriteThread({ rows: rowsOf(), map })
    expect(verifiedChain(rewritten.rows)).toBe(true)
    expect(rewritten.headSeq).toBe(2)
    expect(rewritten.rows[0]?.threadId).toBe(replaceIds({ text: THREAD, map }))
    expect(rewritten.rows[0]?.canonical).not.toContain(SESSION)
    expect(rewritten.maxEpoch).toBe(4)
  })
})
