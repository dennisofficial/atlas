import { StreamStallError } from '@dltech/atlas-agent'
import type { LanguageModelV4 } from '@ai-sdk/provider'
import type { LanguageModel } from 'ai'

import { requireFinish } from './stream-ended-without-finish'

type DoStreamOptions = Parameters<LanguageModelV4['doStream']>[0]

const proxyDoStream = (
  model: LanguageModelV4,
  doStream: (options: DoStreamOptions) => ReturnType<LanguageModelV4['doStream']>,
): LanguageModelV4 =>
  new Proxy(model, {
    get: (target, property, receiver) =>
      property === 'doStream' ? doStream : Reflect.get(target, property, receiver),
  })

export const isV4Model = (model: LanguageModel): model is LanguageModelV4 =>
  typeof model === 'object' && model.specificationVersion === 'v4'

export function withResponseDeadline(args: {
  model: LanguageModelV4
  ttfbMs: number
}): LanguageModelV4 {
  const doStream = (options: DoStreamOptions) => {
    const deadline = new AbortController()
    const followCaller = () => deadline.abort(options.abortSignal?.reason)
    options.abortSignal?.addEventListener('abort', followCaller, { once: true })

    const timer = setTimeout(
      () => deadline.abort(new StreamStallError('the provider did not answer the request in time')),
      args.ttfbMs,
    )

    const answered = args.model.doStream({ ...options, abortSignal: deadline.signal })
    const unanswered = new Promise<never>((_, reject) =>
      deadline.signal.addEventListener('abort', () => reject(deadline.signal.reason), {
        once: true,
      }),
    )

    const guarded = answered.then((result) => ({
      ...result,
      stream: requireFinish({ stream: result.stream, signal: options.abortSignal }),
    }))

    return Promise.race([guarded, unanswered]).finally(() => clearTimeout(timer))
  }

  return proxyDoStream(args.model, doStream)
}
