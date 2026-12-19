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
  carriesToolResultImages,
  DEFAULT_IMAGE_TIER,
  EToolChoice,
  hoistToolResultFiles,
  ModelPort,
  type Assembled,
  type ChunkFilter,
  type EAuthKind,
  type ModelCard,
  type ModelStepResult,
  type ModelTraits,
  type ModelUsage,
  type ProviderIdentity,
  type ProviderOptions,
  type ProviderPrompt,
  type ToolDeclaration,
} from '@dltech/atlas-core'

import type { LogPort } from '@dltech/atlas-observability'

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
import { providerIdentityOf } from './provider-identity'
import { mediaHashesOf, type MediaSource } from './media-source'
import {
  toModelMessages,
  type MediaBytes,
  type MediaUrls,
  type MissingMedia,
} from './message-conversion'
import { isMediaUnavailable } from './media-unavailable'
import { isRejectedThinking, rerunWithoutLatestThinking } from './rejected-thinking'
import { logProviderRefusal } from './refusal-log'
import { toProviderPrompt } from './provider-prompt'
import { toToolSet } from './tool-set'

export type { ChunkFilter }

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

export type ModelCardSource = ModelCard | (() => ModelCard | undefined)

const cardOf = (source: ModelCardSource | undefined): ModelCard | undefined =>
  typeof source === 'function' ? source() : source

export type AiSdkModelPortArgs = {
  model: LanguageModel
  identity?: ProviderIdentity | undefined
  card?: ModelCardSource | undefined
  mediaSource?: MediaSource | undefined
  log?: LogPort | undefined
  auth?: EAuthKind | undefined
  providerOptions?: ProviderOptions | undefined
  telemetry?: TelemetryOptions | undefined
}

export class AiSdkModelPort extends ModelPort {
  private readonly model: LanguageModel
  private readonly declaredIdentity: ProviderIdentity | undefined
  private readonly card: ModelCardSource | undefined
  private readonly mediaSource: MediaSource | undefined
  private readonly log: LogPort | undefined
  private readonly auth: EAuthKind | undefined
  private readonly providerOptions: ProviderOptions | undefined
  private readonly telemetry: TelemetryOptions | undefined
  private readonly missingMedia = new Set<string>()

  constructor(args: AiSdkModelPortArgs) {
    super()
    this.model = args.model
    this.declaredIdentity = args.identity
    this.card = args.card
    this.mediaSource = args.mediaSource
    this.log = args.log
    this.auth = args.auth
    this.providerOptions = args.providerOptions
    this.telemetry = args.telemetry
  }

  get identity(): ProviderIdentity {
    return this.declaredIdentity ?? providerIdentityOf(this.model)
  }

  override traits(): ModelTraits {
    const card = cardOf(this.card)

    return {
      imageTier: card?.imageTier ?? DEFAULT_IMAGE_TIER,
      ...(card?.image === undefined ? {} : { image: card.image }),
      ...(card === undefined ? {} : { contextWindow: card.contextWindow }),
      ...(card?.cost === undefined ? {} : { cost: card.cost }),
      ...(this.auth === undefined ? {} : { auth: this.auth }),
    }
  }

  async step({
    assembled,
    tools,
    signal,
    onChunk,
    toolChoice,
    onUsage,
  }: Parameters<ModelPort['step']>[0]): Promise<ModelStepResult> {
    const { prompt, mediaUrls, mediaBytes } = await this.promptFor({ assembled })
    const run = (sent: ProviderPrompt) =>
      runModelStream({
        model: this.model,
        prompt: sent,
        mediaUrls,
        mediaBytes,
        missingMedia: this.missingMedia,
        tools,
        signal,
        ...(this.providerOptions === undefined ? {} : { providerOptions: this.providerOptions }),
        ...(this.telemetry === undefined ? {} : { telemetry: this.telemetry }),
        ...(onChunk === undefined ? {} : { onChunk }),
        ...(toolChoice === undefined ? {} : { toolChoice }),
        ...(onUsage === undefined ? {} : { onUsage }),
      })
    try {
      return await run(prompt)
    } catch (error) {
      logProviderRefusal({ log: this.log, error, prompt, tools })
      if (isRejectedThinking(error))
        return await rerunWithoutLatestThinking({ error, prompt, run, log: this.log })
      const sent = [...mediaUrls.keys(), ...mediaBytes.keys()]
      if (!(await this.droppedMissingMedia({ error, hashes: sent }))) throw error
      return await run(prompt)
    }
  }

  private async droppedMissingMedia(args: {
    error: unknown
    hashes: readonly string[]
  }): Promise<boolean> {
    if (this.mediaSource === undefined || !isMediaUnavailable(args.error)) return false
    const live = args.hashes.filter((hash) => !this.missingMedia.has(hash))
    if (live.length === 0) return false
    const missing = await this.mediaSource.missingOf(live)
    for (const hash of missing) this.missingMedia.add(hash)
    return missing.length > 0
  }

  private async promptFor({ assembled }: { assembled: Assembled }): Promise<{
    prompt: ProviderPrompt
    mediaUrls: MediaUrls
    mediaBytes: MediaBytes
  }> {
    const provided = toProviderPrompt({ assembled, provider: this.identity })
    const prompt = carriesToolResultImages(cardOf(this.card))
      ? provided
      : { ...provided, messages: hoistToolResultFiles({ messages: provided.messages }) }
    const wanted = mediaHashesOf(prompt.messages).filter((hash) => !this.missingMedia.has(hash))
    return { prompt, ...(await this.mediaFor(wanted)) }
  }

  /**
   * The channel the model's provider takes, not both: a url keeps the pixels out of every later
   * request, and bytes are the only way an inline-only provider ever sees the picture at all. A
   * model that takes neither is handed no picture, and assembly has already named each one.
   */
  private async mediaFor(
    hashes: readonly string[],
  ): Promise<{ mediaUrls: MediaUrls; mediaBytes: MediaBytes }> {
    const none = { mediaUrls: new Map(), mediaBytes: new Map() }
    const source = this.mediaSource
    if (source === undefined || hashes.length === 0) return none

    const support = this.traits().image?.images ?? 'inline'
    if (support === 'url' || support === 'both') {
      return { mediaUrls: await source.urlsFor(hashes), mediaBytes: new Map() }
    }
    if (support === 'inline')
      return { mediaUrls: new Map(), mediaBytes: await source.bytesFor(hashes) }
    return none
  }
}
