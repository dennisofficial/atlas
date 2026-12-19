import type { LanguageModelV4 } from '@ai-sdk/provider'

import type { ModelPort } from '@dltech/atlas-core'

import type { ModelAnswer } from './types'

export const isModelPort = (answer: ModelAnswer | string): answer is ModelPort =>
  typeof answer !== 'string' && 'step' in answer

export const isAiSdkModel = (answer: ModelAnswer | string): answer is LanguageModelV4 =>
  typeof answer !== 'string' && 'specificationVersion' in answer
