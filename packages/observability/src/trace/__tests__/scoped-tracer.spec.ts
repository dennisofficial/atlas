import { describe, expect, it } from 'bun:test'
import { toThreadId } from '@dltech/atlas-core'

import { RecordingTracer } from '../../testing/recording-tracer'
import { ScopedTracer } from '../scoped-tracer'
import { ESpan } from '../trace.port'

describe('ScopedTracer', () => {
  it('stamps its fields on the root span and on every nested span', async () => {
    const recording = new RecordingTracer()
    const trace = new ScopedTracer({ inner: recording, fields: { sessionId: 's-1' } })

    await trace.span({
      name: ESpan.Turn,
      root: true,
      fields: { threadId: toThreadId('t-1') },
      run: () =>
        trace.span({
          name: ESpan.Tool,
          fields: { tool: 'advisor' },
          run: () => trace.span({ name: ESpan.ToolInvoke, run: async () => {} }),
        }),
    })

    expect(recording.spans.map((span) => [span.name, span.fields.sessionId])).toEqual([
      [ESpan.Turn, 's-1'],
      [ESpan.Tool, 's-1'],
      [ESpan.ToolInvoke, 's-1'],
    ])
    expect(recording.named(ESpan.Turn)[0]?.fields.threadId).toBe(toThreadId('t-1'))
    expect(recording.named(ESpan.Tool)[0]?.fields.tool).toBe('advisor')
  })

  it('lets a span name its own value for a scoped field', async () => {
    const recording = new RecordingTracer()
    const trace = new ScopedTracer({ inner: recording, fields: { sessionId: 's-1' } })

    await trace.span({
      name: ESpan.Turn,
      root: true,
      fields: { sessionId: 's-2' },
      run: async () => {},
    })

    expect(recording.named(ESpan.Turn)[0]?.fields.sessionId).toBe('s-2')
  })
})
