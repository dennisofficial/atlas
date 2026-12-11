import { describe, expect, test } from 'bun:test'

import { MockLanguageModelV4 } from 'ai/test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { isAiSdkModel, isModelOptions, isModelPort } from '../model-answer'

describe('reading a model answer', () => {
  test('a name is a built-in model answer', () => {
    const answer = { name: 'anthropic/claude-sonnet-4-6' }
    expect(isModelOptions(answer)).toBe(true)
    expect(isAiSdkModel(answer)).toBe(false)
    expect(isModelPort(answer)).toBe(false)
  })

  test('a specificationVersion is an AI SDK model', () => {
    const answer = new MockLanguageModelV4()
    expect(isAiSdkModel(answer)).toBe(true)
    expect(isModelOptions(answer)).toBe(false)
    expect(isModelPort(answer)).toBe(false)
  })

  test('a step method is a model port', () => {
    const answer = new ScriptedModel([])
    expect(isModelPort(answer)).toBe(true)
    expect(isModelOptions(answer)).toBe(false)
    expect(isAiSdkModel(answer)).toBe(false)
  })
})
