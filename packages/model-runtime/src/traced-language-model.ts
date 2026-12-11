import type {
  LanguageModelV4,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from '@ai-sdk/provider'
import type { ModelCallTag } from '@dltech/atlas-core'
import {
  traceModelCall,
  type ModelCallHandle,
  type ModelCallUsage,
  type SpanFields,
  type TracePort,
} from '@dltech/atlas-observability'

type DoGenerate = LanguageModelV4['doGenerate']
type DoStream = LanguageModelV4['doStream']
type StreamResult = Awaited<ReturnType<DoStream>>

const definedOnly = (usage: Record<keyof ModelCallUsage, number | undefined>): ModelCallUsage =>
  Object.fromEntries(Object.entries(usage).filter(([, count]) => count !== undefined))

export const modelCallUsageOf = (usage: LanguageModelV4Usage): ModelCallUsage =>
  definedOnly({
    inputTokens: usage.inputTokens.total,
    outputTokens: usage.outputTokens.total,
    cacheReadTokens: usage.inputTokens.cacheRead,
    cacheWriteTokens: usage.inputTokens.cacheWrite,
  })

const settledWithSpan = (args: {
  stream: ReadableStream<LanguageModelV4StreamPart>
  handle: ModelCallHandle
  onEnd: (error?: unknown) => void
}): ReadableStream<LanguageModelV4StreamPart> => {
  const reader = args.stream.getReader()
  return new ReadableStream<LanguageModelV4StreamPart>({
    pull: async (controller) => {
      try {
        const next = await reader.read()
        if (next.done) {
          controller.close()
          args.onEnd()
          return
        }
        if (next.value.type === 'finish') args.handle.usage(modelCallUsageOf(next.value.usage))
        controller.enqueue(next.value)
      } catch (error) {
        controller.error(error)
        args.onEnd(error)
      }
    },
    cancel: async (reason) => {
      args.onEnd()
      await reader.cancel(reason)
    },
  })
}

const tracedStream = (args: {
  inner: DoStream
  trace: TracePort | undefined
  span: Omit<Parameters<typeof traceModelCall>[0], 'run' | 'trace'>
}): DoStream => {
  return (options) =>
    new Promise<StreamResult>((resolve, reject) => {
      traceModelCall({
        ...args.span,
        trace: args.trace,
        run: async (handle) => {
          const result = await args.inner(options)
          const ended = new Promise<void>((done, failed) => {
            const handleEnd = (error?: unknown) => (error === undefined ? done() : failed(error))
            options.abortSignal?.addEventListener(
              'abort',
              () => handleEnd(options.abortSignal?.reason),
              { once: true },
            )
            const stream = settledWithSpan({ stream: result.stream, handle, onEnd: handleEnd })
            resolve({ ...result, stream })
          })
          await ended
        },
      }).catch(reject)
    })
}

export function tracedLanguageModel(args: {
  model: LanguageModelV4
  trace: TracePort | undefined
  call: ModelCallTag
  fields?: SpanFields | undefined
}): LanguageModelV4 {
  if (args.trace === undefined) return args.model
  const { model } = args
  const span = {
    call: args.call,
    provider: model.provider,
    model: model.modelId,
    fields: args.fields,
  }
  const doGenerate: DoGenerate = (options) =>
    traceModelCall({
      ...span,
      trace: args.trace,
      run: async (handle) => {
        const result = await model.doGenerate(options)
        handle.usage(modelCallUsageOf(result.usage))
        return result
      },
    })
  const doStream = tracedStream({
    inner: (options) => model.doStream(options),
    trace: args.trace,
    span,
  })
  return new Proxy(model, {
    get: (target, property, receiver) => {
      if (property === 'doGenerate') return doGenerate
      if (property === 'doStream') return doStream
      return Reflect.get(target, property, receiver)
    },
  })
}
