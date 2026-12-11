import type { LanguageModelV4 } from '@ai-sdk/provider'

import type { ModelPort } from '@dltech/atlas-core'

import type { ModelAnswer } from './types'

export const isModelPort = (answer: ModelAnswer): answer is ModelPort => 'step' in answer

export const isAiSdkModel = (answer: ModelAnswer): answer is LanguageModelV4 =>
  'specificationVersion' in answer
