import type { LanguageModelV4 } from '@ai-sdk/provider'
import type { TelemetryOptions } from 'ai'

import { findCard, parseRef, type ProviderOptions } from '@dltech/atlas-core'
import { generatedCatalogue } from '@dltech/atlas-models'

import { AiSdkModelPort } from './ai-sdk-model-port'

const cardFor = (model: LanguageModelV4) => {
  const ref = parseRef(`${model.provider}/${model.modelId}`)
  return ref === undefined ? undefined : findCard({ catalog: generatedCatalogue(), ref })
}

export type AiSdkModelSettings = {
  providerOptions?: ProviderOptions | undefined
  telemetry?: TelemetryOptions | undefined
}

export const createAiSdkModelPort = (
  model: LanguageModelV4,
  settings: AiSdkModelSettings = {},
): AiSdkModelPort =>
  new AiSdkModelPort({
    model,
    card: () => cardFor(model),
    ...(settings.providerOptions === undefined
      ? {}
      : { providerOptions: settings.providerOptions }),
    ...(settings.telemetry === undefined ? {} : { telemetry: settings.telemetry }),
  })
