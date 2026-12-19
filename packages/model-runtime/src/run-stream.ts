import { ModelStreamError, StreamStallError } from '@dltech/atlas-agent'
import { getErrorMessage } from '@ai-sdk/provider'
import {
  InvalidResponseDataError,
  stepCountIs,
  streamText,
  type LanguageModel,
  type TelemetryOptions,
} from 'ai'

import {
  EToolChoice,
  type ChunkFilter,
  type ModelStepResult,
  type ModelUsage,
  type ProviderOptions,
  type ProviderPrompt,
  type ToolDeclaration,
} from '@dltech/atlas-core'

import { createPartAccumulator } from './accumulator'
import { toCoreChunk } from './chunk-conversion'
import { gatewayCostOf } from './gateway-cost'
import { startedUsageOf } from './started-usage'
import { withDiscoveredTools } from './dynamic-tools'
import { firstOutputDeadline } from './first-output'
import { reportsFastSpeed } from './fast-speed'
import { StreamEndedWithoutFinish } from './stream-ended-without-finish'
import { isV4Model, withResponseDeadline } from './response-deadline'
import { toInstructions } from './instructions'
import {
  toModelMessages,
  type MediaBytes,
  type MediaUrls,
  type MissingMedia,
} from './message-conversion'
import { toToolSet } from './tool-set'

const reportNothing = () => {}

const RETRIES_BELONG_TO_THE_POLICY = 0

export type StreamTimeout = { ttfbMs: number; firstChunkMs: number; chunkMs: number }

export const DEFAULT_STREAM_TIMEOUT: StreamTimeout = {
  ttfbMs: 30_000,
  firstChunkMs: 180_000,
  chunkMs: 120_000,
}

const isTruncationReport = (error: unknown): boolean =>
  InvalidResponseDataError.isInstance(error) && error.data === undefined

const mergeProviderOptions = (
  base: ProviderOptions | undefined,
  overlay: ProviderOptions | undefined,
): ProviderOptions | undefined => {
  if (base === undefined) return overlay
  if (overlay === undefined) return base
  const providers = new Set([...Object.keys(base), ...Object.keys(overlay)])
  return Object.fromEntries(
    [...providers].map((provider) => [provider, { ...base[provider], ...overlay[provider] }]),
  )
}

export async function runModelStream(args: {
  model: LanguageModel
  prompt: ProviderPrompt
  tools: readonly ToolDeclaration[]
  signal: AbortSignal
  onChunk?: ChunkFilter
  toolChoice?: EToolChoice | undefined
  streamTimeout?: StreamTimeout | undefined
  mediaUrls?: MediaUrls | undefined
  mediaBytes?: MediaBytes | undefined
  missingMedia?: MissingMedia | undefined
  providerOptions?: ProviderOptions | undefined
  telemetry?: TelemetryOptions | undefined
  onUsage?: ((usage: ModelUsage) => void) | undefined
}): Promise<ModelStepResult> {
  const discovered = withDiscoveredTools({ prompt: args.prompt, tools: args.tools })
  const instructions = toInstructions(discovered.prompt.instructions)
  const promptOptions = mergeProviderOptions(args.providerOptions, discovered.prompt.requestOptions)

  const timeout = args.streamTimeout ?? DEFAULT_STREAM_TIMEOUT
  const deadlineModel = isV4Model(args.model)
    ? withResponseDeadline({ model: args.model, ttfbMs: timeout.ttfbMs })
    : args.model
  const firstOutput = firstOutputDeadline(args.prompt.provider)

  const stream = streamText({
    model: deadlineModel,
    ...(instructions.length > 0 ? { instructions } : {}),
    messages: toModelMessages(discovered.prompt.messages, {
      ...(args.mediaUrls === undefined ? {} : { mediaUrls: args.mediaUrls }),
      ...(args.mediaBytes === undefined ? {} : { mediaBytes: args.mediaBytes }),
      ...(args.missingMedia === undefined ? {} : { missingMedia: args.missingMedia }),
    }),
    tools: toToolSet({ declarations: args.tools, omittedTools: discovered.omittedTools }),
    stopWhen: stepCountIs(1),
    abortSignal:
      firstOutput === undefined ? args.signal : AbortSignal.any([args.signal, firstOutput.signal]),
    maxRetries: RETRIES_BELONG_TO_THE_POLICY,
    timeout: { firstChunkMs: timeout.firstChunkMs, chunkMs: timeout.chunkMs },
    onError: reportNothing,
    ...(args.toolChoice === undefined ? {} : { toolChoice: args.toolChoice }),
    ...(promptOptions === undefined ? {} : { providerOptions: promptOptions }),
    ...(args.telemetry === undefined ? {} : { telemetry: args.telemetry }),
  })

  const accumulator = createPartAccumulator()
  let ranFast = false
  let billedUsd: number | undefined

  try {
    for await (const part of stream.stream) {
      if (part.type === 'abort' && !args.signal.aborted) {
        throw new StreamStallError('the model stream went silent past its timeout')
      }

      if (part.type === 'finish-step' && reportsFastSpeed(part.providerMetadata)) ranFast = true
      if ('providerMetadata' in part) {
        const charged = gatewayCostOf(part.providerMetadata)
        if (charged !== undefined) billedUsd = charged
      }

      const started = startedUsageOf(part)
      if (started !== undefined) args.onUsage?.(started)

      const chunk = toCoreChunk(part)
      if (chunk === null) continue
      firstOutput?.handleChunk(chunk)
      if (chunk.type === 'finish' && chunk.usage !== undefined) args.onUsage?.(chunk.usage)

      const kept = args.onChunk === undefined ? chunk : await args.onChunk(chunk)
      if (kept !== null) accumulator.handle(kept)

      if (part.type === 'error') {
        if (part.error instanceof StreamStallError) throw part.error
        if (part.error instanceof StreamEndedWithoutFinish) throw part.error
        if (isTruncationReport(part.error)) throw new StreamEndedWithoutFinish()
        throw new ModelStreamError({ message: getErrorMessage(part.error), cause: part.error })
      }
    }
  } catch (error) {
    if (!args.signal.aborted) {
      firstOutput?.signal.throwIfAborted()
      throw error
    }
  } finally {
    firstOutput?.clear()
  }
  if (!args.signal.aborted) firstOutput?.signal.throwIfAborted()

  const result = accumulator.finish()
  return {
    ...result,
    ...(ranFast ? { ranFast: true as const } : {}),
    ...(billedUsd === undefined ? {} : { billedUsd }),
  }
}
