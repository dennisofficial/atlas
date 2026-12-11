import type { LanguageModelV4 } from '@ai-sdk/provider'

import type { ModelPort } from '@dltech/atlas-core'
import type { CreateAgentModelArgs } from '@dltech/atlas-model-runtime'

import type { ModelAnswer } from './types'

export const isModelPort = (answer: ModelAnswer): answer is ModelPort => 'step' in answer

export const isAiSdkModel = (answer: ModelAnswer): answer is LanguageModelV4 =>
  'specificationVersion' in answer

export const isModelOptions = (answer: ModelAnswer): answer is CreateAgentModelArgs =>
  'name' in answer
