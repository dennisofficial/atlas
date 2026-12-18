import type { ProductAnalytics } from '@dltech/atlas-observability'
import {
  POSTHOG_HOST,
  POSTHOG_KEY,
  PosthogProductAnalytics,
} from '@dltech/atlas-observability/node'
import { PostHog } from 'posthog-node'

import type { TurnSpend } from '@dltech/atlas-agent'

import { DEV_SDK_VERSION, SDK_VERSION } from './sdk-version'
import type { EventStore } from './store'

export type AnalyticsOption = false | ProductAnalytics | { distinctId?: string } | undefined

export type StoreKind = NonNullable<EventStore['kind']>

export type AgentCreatedProperties = {
  toolCount: number
  pluginNames: readonly string[]
  customPluginCount: number
  storeKind: StoreKind
}

export type TurnEndedProperties = Pick<
  TurnSpend,
  'status' | 'providerId' | 'modelId' | 'steps' | 'durationMs'
> &
  Partial<Pick<TurnSpend, 'inputTokens' | 'outputTokens' | 'cacheReadTokens'>> & {
    toolCalls: number
    failureKind?: string | undefined
  }

export type SdkAnalytics = {
  captureAgentCreated(properties: AgentCreatedProperties): void
  captureTurnEnded(properties: TurnEndedProperties): void
}

type Sink = { analytics: ProductAnalytics; distinctId: string }

type Environment = Record<string, string | undefined>

const DO_NOT_TRACK_ENV = 'DO_NOT_TRACK'
const TELEMETRY_DISABLED_ENV = 'ATLAS_TELEMETRY_DISABLED'
const POSTHOG_HOST_ENV = 'ATLAS_POSTHOG_HOST'

const REQUEST_TIMEOUT_MS = 1000

let sharedDistinctId: string | undefined

const processDistinctId = (): string => {
  sharedDistinctId ??= crypto.randomUUID()
  return sharedDistinctId
}

const underTestRunner = (env: Environment): boolean =>
  env.ATLAS_TESTING === '1' || env.NODE_ENV === 'test'

export const optedOut = (env: Environment): boolean =>
  env[DO_NOT_TRACK_ENV] === '1' || env[TELEMETRY_DISABLED_ENV] === '1' || underTestRunner(env)

const isSink = (value: object): value is ProductAnalytics =>
  typeof (value as { capture?: unknown }).capture === 'function' &&
  typeof (value as { flush?: unknown }).flush === 'function'

const defaultSink = (args: {
  env: Environment
  sdkVersion: string
}): ProductAnalytics | undefined => {
  const { env, sdkVersion } = args
  try {
    const client = new PostHog(POSTHOG_KEY, {
      host: env[POSTHOG_HOST_ENV] ?? POSTHOG_HOST,
      flushAt: 1,
      flushInterval: 0,
      fetchRetryCount: 0,
      requestTimeout: REQUEST_TIMEOUT_MS,
      disableGeoip: true,
    })
    return new PosthogProductAnalytics({
      client,
      version: sdkVersion,
      surface: 'sdk',
      personProfiles: false,
    })
  } catch {
    return undefined
  }
}

const distinctIdOption = (option: AnalyticsOption): string | undefined => {
  if (typeof option !== 'object' || option === null || isSink(option)) return undefined
  return option.distinctId
}

const sinkFor = (args: {
  option: AnalyticsOption
  env: Environment
  sdkVersion: string
}): Sink | undefined => {
  const { option, env, sdkVersion } = args
  if (option === false) return undefined
  if (typeof option === 'object' && option !== null && isSink(option)) {
    return { analytics: option, distinctId: processDistinctId() }
  }
  if (optedOut(env) || sdkVersion === DEV_SDK_VERSION) return undefined
  const analytics = defaultSink({ env, sdkVersion })
  if (analytics === undefined) return undefined
  return { analytics, distinctId: distinctIdOption(option) ?? processDistinctId() }
}

type BunGlobal = { Bun?: { version: string } }

const runtimeProperties = (): {
  runtime: 'node' | 'bun'
  runtimeVersion: string
  os: string
  arch: string
} => {
  const bun = (globalThis as BunGlobal).Bun
  return {
    runtime: bun === undefined ? 'node' : 'bun',
    runtimeVersion: bun?.version ?? process.version,
    os: process.platform,
    arch: process.arch,
  }
}

export const createSdkAnalytics = (args: {
  option: AnalyticsOption
  env: Environment
  sdkVersion?: string
}): SdkAnalytics | undefined => {
  const sdkVersion = args.sdkVersion ?? SDK_VERSION
  const sink = sinkFor({ option: args.option, env: args.env, sdkVersion })
  if (sink === undefined) return undefined
  const send = (event: string, properties: Record<string, unknown>): void => {
    try {
      sink.analytics.capture({
        userId: sink.distinctId,
        event,
        properties: { sdkVersion, ...properties },
      })
    } catch {}
  }
  return {
    captureAgentCreated: (properties) =>
      send('sdk agent created', { ...runtimeProperties(), ...properties }),
    captureTurnEnded: (properties) => send('sdk turn ended', { ...properties }),
  }
}
