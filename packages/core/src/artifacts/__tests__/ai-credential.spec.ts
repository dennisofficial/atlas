import { describe, expect, it } from 'bun:test'

import {
  EAccountOrigin,
  EAccountStatus,
  EAuthKind,
  EAuthProvider,
  toAccountId,
  type Account,
} from '../../credentials/account'
import { EAccountChoice, ENoAccountReason } from '../../credentials/selection'
import {
  chooseArtifactAiAccount,
  declaresArtifactAiCredentialKind,
  declaresArtifactAiName,
  parseArtifactAiCredential,
} from '../ai-credential'

const accountOf = (args: {
  id: string
  provider: EAuthProvider
  kind: EAuthKind
  status?: Account['status']
  updatedAt?: string
}): Account => ({
  id: toAccountId(args.id),
  provider: args.provider,
  kind: args.kind,
  origin: EAccountOrigin.Login,
  label: args.id,
  status: args.status ?? EAccountStatus.Active,
  createdAt: args.updatedAt ?? '2026-01-01T00:00:00.000Z',
  updatedAt: args.updatedAt ?? '2026-01-01T00:00:00.000Z',
})

describe('parseArtifactAiCredential', () => {
  it('parses a bare provider and a provider with a kind', () => {
    expect(parseArtifactAiCredential('gateway')).toEqual({ provider: EAuthProvider.Gateway })
    expect(parseArtifactAiCredential('anthropic:oauth')).toEqual({
      provider: EAuthProvider.Anthropic,
      kind: EAuthKind.Oauth,
    })
    expect(parseArtifactAiCredential('openai:api-key')).toEqual({
      provider: EAuthProvider.OpenAI,
      kind: EAuthKind.ApiKey,
    })
  })

  it.each([
    'typesafe',
    'gateway:oauth',
    'openrouter:oauth',
    'anthropic:plan',
    'anthropic:oauth:extra',
    'unknown',
    '',
  ])('rejects %p', (value) => {
    expect(parseArtifactAiCredential(value)).toBeUndefined()
  })
})

describe('declaresArtifactAiName', () => {
  it('requires an exact kind for a read name', () => {
    const declared = ['anthropic:oauth']
    expect(
      declaresArtifactAiName({
        declared,
        name: { provider: EAuthProvider.Anthropic, kind: EAuthKind.Oauth },
      }),
    ).toBe(true)
    expect(declaresArtifactAiName({ declared, name: { provider: EAuthProvider.Anthropic } })).toBe(
      false,
    )
  })
})

describe('declaresArtifactAiCredentialKind', () => {
  it('lets a bare provider cover any kind', () => {
    expect(
      declaresArtifactAiCredentialKind({
        declared: ['anthropic'],
        provider: EAuthProvider.Anthropic,
        kind: EAuthKind.ApiKey,
      }),
    ).toBe(true)
  })

  it('refuses a kind the artifact did not declare', () => {
    expect(
      declaresArtifactAiCredentialKind({
        declared: ['anthropic:oauth'],
        provider: EAuthProvider.Anthropic,
        kind: EAuthKind.ApiKey,
      }),
    ).toBe(false)
  })
})

describe('chooseArtifactAiAccount', () => {
  const oauth = accountOf({
    id: 'anthropic-oauth',
    provider: EAuthProvider.Anthropic,
    kind: EAuthKind.Oauth,
    updatedAt: '2026-01-02T00:00:00.000Z',
  })
  const apiKey = accountOf({
    id: 'anthropic-key',
    provider: EAuthProvider.Anthropic,
    kind: EAuthKind.ApiKey,
    updatedAt: '2026-01-03T00:00:00.000Z',
  })

  it('follows the active account for a bare provider', () => {
    const choice = chooseArtifactAiAccount({
      accounts: [oauth, apiKey],
      activeAccounts: [{ provider: EAuthProvider.Anthropic, accountId: oauth.id }],
      name: { provider: EAuthProvider.Anthropic },
    })
    expect(choice).toEqual({ type: EAccountChoice.Chosen, account: oauth })
  })

  it('uses the active account when it has the requested kind', () => {
    const choice = chooseArtifactAiAccount({
      accounts: [oauth, apiKey],
      activeAccounts: [{ provider: EAuthProvider.Anthropic, accountId: oauth.id }],
      name: { provider: EAuthProvider.Anthropic, kind: EAuthKind.Oauth },
    })
    expect(choice).toEqual({ type: EAccountChoice.Chosen, account: oauth })
  })

  it('falls to the freshest account of the kind when the active one has another kind', () => {
    const choice = chooseArtifactAiAccount({
      accounts: [oauth, apiKey],
      activeAccounts: [{ provider: EAuthProvider.Anthropic, accountId: oauth.id }],
      name: { provider: EAuthProvider.Anthropic, kind: EAuthKind.ApiKey },
    })
    expect(choice).toEqual({ type: EAccountChoice.Chosen, account: apiKey })
  })

  it('refuses when no account has the requested kind', () => {
    const choice = chooseArtifactAiAccount({
      accounts: [apiKey],
      activeAccounts: [],
      name: { provider: EAuthProvider.Anthropic, kind: EAuthKind.Oauth },
    })
    expect(choice).toEqual({
      type: EAccountChoice.Refused,
      reason: ENoAccountReason.NoneAtAll,
    })
  })
})
