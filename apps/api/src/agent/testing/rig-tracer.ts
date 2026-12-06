import { AsyncLocalStorage } from 'node:async_hooks'

import {
  NULL_SPAN_HANDLE,
  recordsOutsideTrace,
  spanAttributesOf,
  TracePort,
  type ESpan,
  type LogPort,
  type SpanFields,
  type SpanRequest,
} from '@dltech/atlas-observability'

export const SPAN_LOG_MESSAGE = 'span ended'

const tenthOf = (ms: number): number => Math.round(ms * 10) / 10

export class LogTracer extends TracePort {
  private readonly active = new AsyncLocalStorage<ESpan>()

  constructor(private readonly log: LogPort) {
    super()
  }

  async span<T>(request: SpanRequest<T>): Promise<T> {
    const { name, fields, run } = request
    const parent = this.active.getStore()
    if (parent === undefined && !recordsOutsideTrace(request)) return run(NULL_SPAN_HANDLE)
    let current: SpanFields = { ...fields }
    const startedAt = Date.now()
    const startedMark = performance.now()
    try {
      return await this.active.run(name, () =>
        run({
          set: (more) => {
            current = { ...current, ...more }
          },
          mark: () => {},
        }),
      )
    } finally {
      this.log.info({
        source: 'rig.span',
        message: SPAN_LOG_MESSAGE,
        data: {
          span: name,
          parent: request.root === true ? undefined : parent,
          startedAt,
          ms: tenthOf(performance.now() - startedMark),
          ...spanAttributesOf(current),
        },
      })
    }
  }
}
