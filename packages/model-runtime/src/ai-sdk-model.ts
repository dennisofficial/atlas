import type { LanguageModelV4 } from '@ai-sdk/provider'

import { findCard, parseRef } from '@dltech/atlas-core'
import { generatedCatalogue } from '@dltech/atlas-models'

import { AiSdkModelPort } from './ai-sdk-model-port'

const cardFor = (model: LanguageModelV4) => {
  const ref = parseRef(`${model.provider}/${model.modelId}`)
  return ref === undefined ? undefined : findCard({ catalog: generatedCatalogue(), ref })
}

export const createAiSdkModelPort = (model: LanguageModelV4): AiSdkModelPort =>
  new AiSdkModelPort({ model, card: () => cardFor(model) })
