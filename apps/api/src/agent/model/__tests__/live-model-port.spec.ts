import { describe, expect, it, mock } from 'bun:test'

import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'
import {
  EAuthKind,
  EEffort,
  EFailover,
  EImageTier,
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  toAccountId,
  toEventId,
  type Assembled,
  type ModelCard,
  type ModelStepResult,
  type NormalizedProviderFailure,
} from '@dltech/atlas-core'

import type { ModelConfig } from '../../config/agent-host-config'
import type { ResolvedRoleModel } from '../../config/model-config'
import { AgentHostCredentialPort } from '../../config/agent-host-credential-port'
import type { IssuedModelToken } from '../../tokens/oauth-types'
import { fakeModelSourceOf } from '../../testing/model-source'
import { AiSdkModelPort } from '@dltech/atlas-model-runtime'
import { LiveModelPort } from '../live-model-port'

type Configured = Extract<ModelConfig, { configured: true }>

const configured = (over: Partial<Configured> = {}): Configured => ({
  configured: true,
  ref: { providerId: 'anthropic', modelId: 'claude-haiku-4-5' },
  effort: EEffort.Medium,
  fast: false,
  accountId: 'acct-1',
  credential: { kind: 'api-key', apiKey: 'sk-one' },
  ...over,
})

const resolvedOf = (config: ModelConfig): ResolvedRoleModel => fakeModelSourceOf(config).main

const labelOf = (config: ModelConfig): string =>
  config.configured === true ? config.accountId : 'none'

const oauthConfig = (accountId: string, connectionId: string): Configured =>
  configured({ accountId, credential: { kind: 'oauth', connectionId } })

const cardOf = (config: Configured): ModelCard => ({
  ref: config.ref,
  label: config.ref.modelId,
  api: 'anthropic-messages',
  contextWindow: config.ref.modelId === 'gpt-5' ? 400_000 : 200_000,
  imageTier: EImageTier.Standard,
})

const parts = (text: string): LanguageModelV4StreamPart[] => [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: text },
  { type: 'text-end', id: 't' },
  {
    type: 'finish',
    finishReason: { unified: 'stop', raw: 'stop' },
    usage: {
      inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 1, text: 1, reasoning: 0 },
    },
  },
]

const streamOf = (text: string): ReadableStream<LanguageModelV4StreamPart> =>
  new ReadableStream({
    start(controller) {
      for (const part of parts(text)) controller.enqueue(part)
      controller.close()
    },
  })

const innerFor = (args: {
  config: ModelConfig
  answer: string
  builds: string[]
  onCall?: () => Promise<void>
}): AiSdkModelPort => {
  args.builds.push(args.answer)
  const config = args.config.configured === true ? args.config : configured()
  return new AiSdkModelPort({
    model: new MockLanguageModelV4({
      doStream: async () => {
        await args.onCall?.()
        return { stream: streamOf(args.answer) }
      },
    }),
    identity: { id: config.ref.providerId, modelId: config.ref.modelId },
    card: () => cardOf(config),
  })
}

const assembled: Assembled = {
  system: [],
  messages: [
    {
      message: { role: 'user', content: [{ type: 'text', text: 'hi' }] },
      origin: { eventId: toEventId('e1'), seq: 1 },
    },
  ],
}

const stepArgs = { assembled, tools: [], signal: new AbortController().signal }

const textOf = (result: ModelStepResult): string =>
  result.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('')

describe('LiveModelPort', () => {
  it('keeps the port it built when the read config is unchanged', async () => {
    const builds: string[] = []
    const config = configured()
    const port = new LiveModelPort({
      initial: resolvedOf(config),
      read: async () => resolvedOf({ ...config, ref: { ...config.ref } }),
      build: (next) => innerFor({ config: next.config, answer: 'first', builds }),
    })
    expect(builds).toEqual(['first'])
    expect(textOf(await port.step(stepArgs))).toBe('first')
    expect(textOf(await port.step(stepArgs))).toBe('first')
    expect(builds).toEqual(['first'])
  })

  it('runs the next step on a port built for the switched account', async () => {
    const builds: string[] = []
    let current = configured({ accountId: 'acct-1' })
    const port = new LiveModelPort({
      initial: resolvedOf(current),
      read: async () => resolvedOf(current),
      build: (next) => innerFor({ config: next.config, answer: labelOf(next.config), builds }),
    })
    expect(textOf(await port.step(stepArgs))).toBe('acct-1')
    current = configured({ accountId: 'acct-2' })
    expect(textOf(await port.step(stepArgs))).toBe('acct-2')
    expect(builds).toEqual(['acct-1', 'acct-2'])
  })

  it('follows a ref change in identity and traits', async () => {
    const builds: string[] = []
    let current: ModelConfig = configured()
    const port = new LiveModelPort({
      initial: resolvedOf(current),
      read: async () => resolvedOf(current),
      build: (next) =>
        innerFor({
          config: next.config,
          answer: next.choice.ref.modelId,
          builds,
        }),
    })
    expect(port.identity).toEqual({ id: 'anthropic', modelId: 'claude-haiku-4-5' })
    expect(port.traits().contextWindow).toBe(200_000)
    current = configured({ ref: { providerId: 'openai', modelId: 'gpt-5' }, effort: EEffort.High })
    expect(textOf(await port.step(stepArgs))).toBe('gpt-5')
    expect(port.identity).toEqual({ id: 'openai', modelId: 'gpt-5' })
    expect(port.traits().contextWindow).toBe(400_000)
  })

  it('keeps the current port and reports a failed read instead of failing the step', async () => {
    const builds: string[] = []
    const failures: unknown[] = []
    const port = new LiveModelPort({
      initial: resolvedOf(configured()),
      read: async () => {
        throw new Error('database is restarting')
      },
      build: (next) => innerFor({ config: next.config, answer: 'kept', builds }),
      onReadFailure: (error) => failures.push(error),
    })
    expect(textOf(await port.step(stepArgs))).toBe('kept')
    expect(builds).toEqual(['kept'])
    expect(failures).toHaveLength(1)
    expect(failures[0]).toBeInstanceOf(Error)
  })

  it('keeps the current port and reports a read that passes the timeout', async () => {
    const builds: string[] = []
    const timeouts: number[] = []
    const port = new LiveModelPort({
      initial: resolvedOf(configured({ accountId: 'acct-1' })),
      read: () => new Promise<ResolvedRoleModel>(() => undefined),
      build: (next) => innerFor({ config: next.config, answer: labelOf(next.config), builds }),
      onReadTimeout: ({ timeoutMs }) => timeouts.push(timeoutMs),
      readTimeoutMs: 20,
    })
    const started = Date.now()
    expect(textOf(await port.step(stepArgs))).toBe('acct-1')
    expect(Date.now() - started).toBeLessThan(500)
    expect(builds).toEqual(['acct-1'])
    expect(timeouts).toEqual([20])
  })

  it('applies a switch read inside the timeout', async () => {
    const builds: string[] = []
    const timeouts: number[] = []
    const port = new LiveModelPort({
      initial: resolvedOf(configured({ accountId: 'acct-1' })),
      read: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5))
        return resolvedOf(configured({ accountId: 'acct-2' }))
      },
      build: (next) => innerFor({ config: next.config, answer: labelOf(next.config), builds }),
      onReadTimeout: ({ timeoutMs }) => timeouts.push(timeoutMs),
      readTimeoutMs: 200,
    })
    expect(textOf(await port.step(stepArgs))).toBe('acct-2')
    expect(timeouts).toEqual([])
  })

  it('reports a failed read even without a failure handler', async () => {
    const port = new LiveModelPort({
      initial: resolvedOf(configured()),
      read: async () => {
        throw new Error('database is restarting')
      },
      build: (next) => innerFor({ config: next.config, answer: 'kept', builds: [] }),
    })
    expect(textOf(await port.step(stepArgs))).toBe('kept')
  })

  it('issues a token for the new connection after an account switch', async () => {
    const issued: string[] = []
    const answers: string[] = []
    const token = (connectionId: string): IssuedModelToken => ({
      accessToken: `token-${connectionId}`,
      expiresAt: '2099-01-01T00:00:00.000Z',
      refreshAfter: '2099-01-01T00:00:00.000Z',
      generation: 1,
    })
    const tokens = {
      issue: async (input: { userId: string; connectionId: string }): Promise<IssuedModelToken> => {
        issued.push(input.connectionId)
        return token(input.connectionId)
      },
    }
    const build = ({ config }: ResolvedRoleModel): AiSdkModelPort => {
      const credentials = new AgentHostCredentialPort({ userId: 'user-1', model: config, tokens })
      return innerFor({
        config: config.configured === true ? config : configured(),
        answer: 'ok',
        builds: [],
        onCall: async () => {
          const credential = await credentials.read()
          answers.push(credential.kind === EAuthKind.Oauth ? credential.accessToken : 'api-key')
        },
      })
    }
    let current: ModelConfig = oauthConfig('acct-1', 'conn-1')
    const port = new LiveModelPort({
      initial: resolvedOf(current),
      read: async () => resolvedOf(current),
      build,
    })
    await port.step(stepArgs)
    expect(answers).toEqual(['token-conn-1'])
    current = oauthConfig('acct-2', 'conn-2')
    await port.step(stepArgs)
    expect(issued).toEqual(['conn-1', 'conn-2'])
    expect(answers).toEqual(['token-conn-1', 'token-conn-2'])
  })
})

const quotaFailure: NormalizedProviderFailure = {
  kind: EProviderFailureKind.Quota,
  scope: EProviderFailureScope.Credential,
  retry: EProviderRetry.Never,
  message: 'usage limit reached',
}

describe('LiveModelPort on a used-up account', () => {
  it('moves the active account and answers from the account it moved to', async () => {
    const builds: string[] = []
    const asked: { provider: string; fromAccountId: string; tried: readonly string[] }[] = []
    let current: ModelConfig = configured({ accountId: 'acct-1' })
    const port = new LiveModelPort({
      initial: resolvedOf(current),
      read: async () => resolvedOf(current),
      build: (next) => innerFor({ config: next.config, answer: labelOf(next.config), builds }),
      rotate: async (args) => {
        asked.push(args)
        current = configured({ accountId: 'acct-2' })
        return 'acct-2'
      },
    })
    await port.step(stepArgs)

    const result = await port.failover({ failure: quotaFailure, tried: [] })

    expect(result).toEqual({ type: EFailover.Switched, left: toAccountId('acct-1') })
    expect(asked).toEqual([{ provider: 'anthropic', fromAccountId: 'acct-1', tried: [] }])
    expect(textOf(await port.step(stepArgs))).toBe('acct-2')
    expect(builds).toEqual(['acct-1', 'acct-2'])
  })

  it('answers no switch when no account is left', async () => {
    const port = new LiveModelPort({
      initial: resolvedOf(configured()),
      read: async () => resolvedOf(configured()),
      build: (next) => innerFor({ config: next.config, answer: 'kept', builds: [] }),
      rotate: async () => undefined,
    })

    expect(await port.failover({ failure: quotaFailure, tried: ['acct-1'] })).toEqual({
      type: EFailover.None,
    })
  })

  it('leaves a rate limit on the same account', async () => {
    const rotate = mock(async () => 'acct-2')
    const port = new LiveModelPort({
      initial: resolvedOf(configured()),
      read: async () => resolvedOf(configured()),
      build: (next) => innerFor({ config: next.config, answer: 'kept', builds: [] }),
      rotate,
    })

    const result = await port.failover({
      failure: { ...quotaFailure, kind: EProviderFailureKind.RateLimited },
      tried: [],
    })

    expect(result).toEqual({ type: EFailover.None })
    expect(rotate).not.toHaveBeenCalled()
  })

  it('answers no switch when the port holds no rotation, and when the model is unconfigured', async () => {
    const fixed = new LiveModelPort({
      initial: resolvedOf(configured()),
      read: async () => resolvedOf(configured()),
      build: (next) => innerFor({ config: next.config, answer: 'kept', builds: [] }),
    })
    const unconfigured = new LiveModelPort({
      initial: resolvedOf({ configured: false, gap: 'no model account' }),
      read: async () => resolvedOf({ configured: false, gap: 'no model account' }),
      build: () => innerFor({ config: configured(), answer: 'kept', builds: [] }),
      rotate: async () => 'acct-2',
    })

    expect(await fixed.failover({ failure: quotaFailure, tried: [] })).toEqual({
      type: EFailover.None,
    })
    expect(await unconfigured.failover({ failure: quotaFailure, tried: [] })).toEqual({
      type: EFailover.None,
    })
  })
})
