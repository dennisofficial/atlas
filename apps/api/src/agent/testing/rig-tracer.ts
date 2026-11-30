import { AsyncLocalStorage } from 'node:async_hooks'

import {
  NULL_SPAN_HANDLE,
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

  async span<T>({ name, fields, root, run }: SpanRequest<T>): Promise<T> {
    const parent = this.active.getStore()
    if (root !== true && parent === undefined) return run(NULL_SPAN_HANDLE)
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
          parent: root === true ? undefined : parent,
          startedAt,
          ms: tenthOf(performance.now() - startedMark),
          ...spanAttributesOf(current),
        },
      })
    }
  }
}
