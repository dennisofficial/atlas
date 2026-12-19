import { type LanguageModel, type TelemetryOptions } from 'ai'

import {
  carriesToolResultImages,
  DEFAULT_IMAGE_TIER,
  hoistToolResultFiles,
  ModelPort,
  type Assembled,
  type EAuthKind,
  type ModelCard,
  type ModelStepResult,
  type ModelTraits,
  type ProviderIdentity,
  type ProviderOptions,
  type ProviderPrompt,
} from '@dltech/atlas-core'

import type { LogPort } from '@dltech/atlas-observability'

import { providerIdentityOf } from './provider-identity'
import { mediaHashesOf, type MediaSource } from './media-source'
import type { MediaBytes, MediaUrls } from './message-conversion'
import { isMediaUnavailable } from './media-unavailable'
import { isRejectedThinking, rerunWithoutLatestThinking } from './rejected-thinking'
import { logProviderRefusal } from './refusal-log'
import { toProviderPrompt } from './provider-prompt'
import { runModelStream } from './run-stream'

export type { ChunkFilter } from '@dltech/atlas-core'
export { DEFAULT_STREAM_TIMEOUT, runModelStream, type StreamTimeout } from './run-stream'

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
