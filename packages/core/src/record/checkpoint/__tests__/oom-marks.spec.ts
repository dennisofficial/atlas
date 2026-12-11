import { describe, expect, it } from 'bun:test'

import { toRunId, toThreadId } from '../../../events/ids'
import { GENESIS_HASH } from '../../chain'
import type { RecordEvent, RecordEventBody } from '../../event'
import { foldHostState, initialHostState, stepHostState } from '../host-state'
import { CORE_SAMPLES } from '../key/core-samples'
import { RECORD_SAMPLES } from '../key/record-samples'

const THREAD = toThreadId('oom-marks')

const stamped = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  bodies.map(
    (body, index) =>
      ({
        ...body,
        id: `${THREAD}:${index + 1}`,
        seq: index + 1,
        threadId: THREAD,
        runId: toRunId('run-1'),
        depth: 0,
        at: new Date(Date.UTC(2026, 11, 11, 12, 0, index)).toISOString(),
        epoch: 1,
        prevHash: GENESIS_HASH,
      }) as RecordEvent,
  )

const OOM = { ...CORE_SAMPLES['pod-ran-out-of-memory'], incidentId: 'oom-old' }

const summarisedThrough = (throughSeq: number): RecordEventBody => ({
  ...RECORD_SAMPLES['history-summarised'],
  fromSeq: 1,
  throughSeq,
})

const REWOUND_PAST_OOM: RecordEventBody = { ...RECORD_SAMPLES['history-rewound'], toSeq: 1 }

describe('the out-of-memory marks', () => {
  it('keep an incident that a later summary hides, when the log is folded in one batch', () => {
    const events = stamped([RECORD_SAMPLES['turn-started'], OOM, summarisedThrough(2)])

    const state = foldHostState({ state: initialHostState, events })

    expect(state.marks.oomIncidentIds).toEqual(['oom-old'])
  })

  it('keep an incident that a later rewind hides, so a rewind never posts it again', () => {
    const events = stamped([RECORD_SAMPLES['turn-started'], OOM, REWOUND_PAST_OOM])

    const state = foldHostState({ state: initialHostState, events })

    expect(state.marks.oomIncidentIds).toEqual(['oom-old'])
  })

  it('match the marks of the same log folded one event at a time', () => {
    const events = stamped([RECORD_SAMPLES['turn-started'], OOM, summarisedThrough(2)])

    const batch = foldHostState({ state: initialHostState, events })
    const stepped = events.reduce(stepHostState, initialHostState)

    expect(batch.marks.oomIncidentIds).toEqual(stepped.marks.oomIncidentIds)
  })
})
