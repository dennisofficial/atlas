import { describe, expect, test } from 'bun:test'

import { MockLanguageModelV4 } from 'ai/test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { isAiSdkModel, isModelPort } from '../model-answer'

describe('reading a model answer', () => {
  test('a specificationVersion is an AI SDK model', () => {
    const answer = new MockLanguageModelV4()
    expect(isAiSdkModel(answer)).toBe(true)
    expect(isModelPort(answer)).toBe(false)
  })

  test('a step method is a model port', () => {
    const answer = new ScriptedModel([])
    expect(isModelPort(answer)).toBe(true)
    expect(isAiSdkModel(answer)).toBe(false)
  })
})
