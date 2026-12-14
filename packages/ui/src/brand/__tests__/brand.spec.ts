import { describe, expect, it } from 'bun:test'

import { BRAND_PATHS, brandOfModel, brandOfProvider, EBrand } from '../index'

describe('brandOfProvider', () => {
  it('maps every connected model provider to its brand', () => {
    expect(brandOfProvider('anthropic')).toBe(EBrand.Anthropic)
    expect(brandOfProvider('openai')).toBe(EBrand.OpenAI)
    expect(brandOfProvider('openrouter')).toBe(EBrand.OpenRouter)
    expect(brandOfProvider('inference')).toBe(EBrand.Inference)
    expect(brandOfProvider('gateway')).toBe(EBrand.Vercel)
  })

  it('gives no brand to a provider it does not know', () => {
    expect(brandOfProvider('google')).toBeUndefined()
    expect(brandOfProvider('')).toBeUndefined()
  })
})

describe('brandOfModel', () => {
  it('shows the upstream vendor mark for a gateway-routed model', () => {
    expect(brandOfModel({ providerId: 'gateway', modelId: 'deepseek/deepseek-chat' })).toBe(
      EBrand.DeepSeek,
    )
  })

  it('strips a leading tilde from an OpenRouter vendor', () => {
    expect(brandOfModel({ providerId: 'openrouter', modelId: '~anthropic/claude-opus-4-5' })).toBe(
      EBrand.Anthropic,
    )
  })

  it('maps the xAI, Moonshot, Qwen, Zai, Mistral and Meta vendor aliases', () => {
    expect(brandOfModel({ providerId: 'gateway', modelId: 'x-ai/grok-4' })).toBe(EBrand.Grok)
    expect(brandOfModel({ providerId: 'gateway', modelId: 'xai/grok-4' })).toBe(EBrand.Grok)
    expect(brandOfModel({ providerId: 'gateway', modelId: 'moonshotai/kimi-k2' })).toBe(EBrand.Kimi)
    expect(brandOfModel({ providerId: 'gateway', modelId: 'alibaba/qwen-3' })).toBe(EBrand.Qwen)
    expect(brandOfModel({ providerId: 'openrouter', modelId: 'z-ai/glm-4.5' })).toBe(EBrand.Zai)
    expect(brandOfModel({ providerId: 'openrouter', modelId: 'mistralai/mistral-large' })).toBe(
      EBrand.Mistral,
    )
    expect(brandOfModel({ providerId: 'openrouter', modelId: 'meta-llama/llama-4' })).toBe(
      EBrand.Meta,
    )
  })

  it('falls back to the router mark for an unknown vendor', () => {
    expect(brandOfModel({ providerId: 'gateway', modelId: 'mystery/model-1' })).toBe(EBrand.Vercel)
    expect(brandOfModel({ providerId: 'openrouter', modelId: 'mystery/model-1' })).toBe(
      EBrand.OpenRouter,
    )
  })

  it('reads the model family from an unprefixed Inference.net id', () => {
    const inference = (modelId: string) => brandOfModel({ providerId: 'inference', modelId })
    expect(inference('claude-opus-4-6')).toBe(EBrand.Anthropic)
    expect(inference('deepseek-v4.1-flash-1017')).toBe(EBrand.DeepSeek)
    expect(inference('gemini-3.5-flash')).toBe(EBrand.Gemini)
    expect(inference('gemma-3-27b-it')).toBe(EBrand.Gemini)
    expect(inference('glm-5.3')).toBe(EBrand.Zai)
    expect(inference('gpt-6-sol')).toBe(EBrand.OpenAI)
    expect(inference('grok-4.6')).toBe(EBrand.Grok)
    expect(inference('kimi-k3-fast')).toBe(EBrand.Kimi)
    expect(inference('llama-3.3-70b-instruct')).toBe(EBrand.Meta)
    expect(inference('minimax-m3.1-flash')).toBe(EBrand.MiniMax)
    expect(inference('qwen3-14b')).toBe(EBrand.Qwen)
    expect(inference('ergo-1.0')).toBe(EBrand.Inference)
    expect(inference('inference-net/schematron-v2-small')).toBe(EBrand.Inference)
  })

  it('reads the model family when the vendor prefix names a host', () => {
    expect(brandOfModel({ providerId: 'gateway', modelId: 'fireworks/kimi-k2' })).toBe(EBrand.Kimi)
  })

  it('maps a direct provider with no vendor prefix', () => {
    expect(brandOfModel({ providerId: 'anthropic', modelId: 'claude-opus-4-5' })).toBe(
      EBrand.Anthropic,
    )
    expect(brandOfModel({ providerId: 'openai', modelId: 'gpt-5' })).toBe(EBrand.OpenAI)
  })
})

describe('BRAND_PATHS', () => {
  it('holds a titled path for every brand', () => {
    for (const brand of Object.values(EBrand)) {
      const path = BRAND_PATHS[brand]
      expect(path.title.length).toBeGreaterThan(0)
      expect(path.d.startsWith('M')).toBe(true)
    }
  })
})
