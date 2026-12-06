import type { ModelCallTag, ModelUsage } from '@dltech/atlas-core'

import { ESpan, spanWith, type SpanFields, type SpanHandle, type TracePort } from './trace.port'

export type ModelCallUsage = Partial<ModelUsage>

export type ModelCallHandle = SpanHandle & {
  usage(usage: ModelCallUsage | undefined): void
}

export const usageFieldsOf = (usage: ModelCallUsage | undefined): SpanFields =>
  usage === undefined
    ? {}
    : {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cacheReadTokens: usage.cacheReadTokens,
        cacheWriteTokens: usage.cacheWriteTokens,
      }

/** The one `model.call` span of every model request; it opens its own trace outside one. */
export const traceModelCall = <T>(args: {
  trace: TracePort | undefined
  call: ModelCallTag
  provider: string
  model: string
  fields?: SpanFields | undefined
  run: (handle: ModelCallHandle) => Promise<T>
}): Promise<T> =>
  spanWith(args.trace, {
    name: ESpan.ModelCall,
    rootWhenOrphan: true,
    fields: {
      ...args.fields,
      purpose: args.call.purpose,
      provider: args.provider,
      model: args.model,
      ...(args.call.threadId === undefined ? {} : { threadId: args.call.threadId }),
    },
    run: (span) =>
      args.run({
        set: (fields) => span.set(fields),
        mark: (mark) => span.mark(mark),
        usage: (usage) => span.set(usageFieldsOf(usage)),
      }),
  })
