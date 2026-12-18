import { describe, expect, test } from 'bun:test'

import { ProductAnalytics, type ProductAnalyticsProperties } from '@dltech/atlas-observability'

import { createSdkAnalytics } from '../analytics'
import { DEV_SDK_VERSION } from '../sdk-version'

type Captured = { userId: string; event: string; properties?: ProductAnalyticsProperties }

class FakeAnalytics extends ProductAnalytics {
  readonly captured: Captured[] = []

  capture(args: Captured): void {
    this.captured.push(args)
  }

  async flush(): Promise<void> {}
}

const agentCreated = {
  toolCount: 2,
  pluginNames: ['web'] as const,
  customPluginCount: 1,
  storeKind: 'memory' as const,
}

const turnEnded = {
  status: 'completed',
  providerId: 'anthropic',
  modelId: 'claude-opus-4-5',
  steps: 3,
  toolCalls: 2,
  durationMs: 1200,
  inputTokens: 100,
  outputTokens: 40,
  cacheReadTokens: 60,
}

describe('sdk analytics', () => {
  test('captures agent created and turn ended with only the listed properties', () => {
    const sink = new FakeAnalytics()
    const analytics = createSdkAnalytics({ option: sink, env: {} })
    analytics?.captureAgentCreated(agentCreated)
    analytics?.captureTurnEnded(turnEnded)

    const [created, ended] = sink.captured
    expect(created?.event).toBe('sdk agent created')
    expect(created?.properties).toMatchObject({
      sdkVersion: expect.any(String),
      runtime: 'bun',
      runtimeVersion: expect.any(String),
      os: expect.any(String),
      arch: expect.any(String),
      toolCount: 2,
      pluginNames: ['web'],
      customPluginCount: 1,
      storeKind: 'memory',
    })
    expect(ended?.event).toBe('sdk turn ended')
    expect(ended?.properties).toEqual({ sdkVersion: expect.any(String), ...turnEnded })
  })

  test('every agent in the process shares one random distinct id', () => {
    const first = new FakeAnalytics()
    const second = new FakeAnalytics()
    createSdkAnalytics({ option: first, env: {} })?.captureTurnEnded(turnEnded)
    createSdkAnalytics({ option: second, env: {} })?.captureTurnEnded(turnEnded)

    expect(first.captured[0]?.userId).toBe(second.captured[0]?.userId)
    expect(first.captured[0]?.userId).toMatch(/^[0-9a-f-]{36}$/)
  })

  test('analytics false disables capture', () => {
    expect(createSdkAnalytics({ option: false, env: {} })).toBeUndefined()
  })

  test('DO_NOT_TRACK=1 disables the default sink', () => {
    expect(
      createSdkAnalytics({ option: { distinctId: 'x' }, env: { DO_NOT_TRACK: '1' } }),
    ).toBeUndefined()
  })

  test('ATLAS_TELEMETRY_DISABLED=1 disables the default sink', () => {
    expect(
      createSdkAnalytics({ option: undefined, env: { ATLAS_TELEMETRY_DISABLED: '1' } }),
    ).toBeUndefined()
  })

  test('a source build sends nothing through the default sink', () => {
    expect(
      createSdkAnalytics({ option: undefined, env: {}, sdkVersion: DEV_SDK_VERSION }),
    ).toBeUndefined()
  })

  test('a released build keeps the default sink', () => {
    const env = { ATLAS_POSTHOG_HOST: 'http://127.0.0.1:9' }
    expect(createSdkAnalytics({ option: undefined, env, sdkVersion: '1.2.3' })).toBeDefined()
  })

  test('a source build still uses an explicit sink', () => {
    const sink = new FakeAnalytics()
    createSdkAnalytics({ option: sink, env: {}, sdkVersion: DEV_SDK_VERSION })?.captureTurnEnded(
      turnEnded,
    )
    expect(sink.captured).toHaveLength(1)
  })

  test('an explicit sink is used even when an env opt-out is set', () => {
    const sink = new FakeAnalytics()
    const analytics = createSdkAnalytics({ option: sink, env: { DO_NOT_TRACK: '1' } })
    analytics?.captureTurnEnded(turnEnded)
    expect(sink.captured).toHaveLength(1)
  })
})
