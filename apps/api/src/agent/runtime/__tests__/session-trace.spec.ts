import { describe, expect, it } from 'bun:test'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import { sessionTraceOf } from '../session-trace'

describe('sessionTraceOf', () => {
  it('traces as the user and stamps the session on every span', async () => {
    const recording = new RecordingTracer()
    const distinctIds: string[] = []
    const trace = sessionTraceOf({
      traceFor: (distinctId) => {
        distinctIds.push(distinctId)
        return recording
      },
      userId: 'user-1',
      sessionId: 's-1',
    })

    await trace?.span({
      name: ESpan.Turn,
      root: true,
      run: () => trace.span({ name: ESpan.ModelCall, run: async () => {} }),
    })

    expect(distinctIds).toEqual(['user-1'])
    expect(recording.spans.map((span) => span.fields.sessionId)).toEqual(['s-1', 's-1'])
  })

  it('traces nothing when the host has no tracer', () => {
    expect(sessionTraceOf({ traceFor: undefined, userId: 'user-1', sessionId: 's-1' })).toBe(
      undefined,
    )
  })
})
