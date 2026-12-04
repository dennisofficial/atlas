import { describe, expect, it } from 'bun:test'

import {
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  type NormalizedProviderFailure,
} from '../../models/provider-failure'
import { EAccountStatus, EAuthKind, EAuthProvider } from '../account'
import { nextRotationAccountOf, rotatesOn, type RotationAccount } from '../rotation'

const account = (args: {
  id: string
  provider?: string
  kind?: string
  status?: string
  createdAt?: string | Date
}): RotationAccount => ({
  id: args.id,
  provider: args.provider ?? EAuthProvider.Anthropic,
  kind: args.kind ?? EAuthKind.Oauth,
  status: args.status ?? EAccountStatus.Active,
  createdAt: args.createdAt ?? '2026-01-01T00:00:00.000Z',
})

const nextIdOf = (args: {
  accounts: readonly RotationAccount[]
  fromAccountId: string
  tried?: readonly string[]
}): string | undefined =>
  nextRotationAccountOf({
    accounts: args.accounts,
    fromAccountId: args.fromAccountId,
    tried: args.tried ?? [],
  })?.id

const failure = (over: Partial<NormalizedProviderFailure> = {}): NormalizedProviderFailure => ({
  kind: EProviderFailureKind.Quota,
  scope: EProviderFailureScope.Credential,
  retry: EProviderRetry.Never,
  message: 'usage limit reached',
  ...over,
})

describe('rotatesOn', () => {
  it('rotates on a used-up credential, whether the message came back or was thrown', () => {
    expect(rotatesOn(failure())).toBe(true)
  })

  it('leaves a rate limit alone', () => {
    expect(rotatesOn(failure({ kind: EProviderFailureKind.RateLimited }))).toBe(false)
  })

  it('leaves a rejected credential alone', () => {
    expect(rotatesOn(failure({ kind: EProviderFailureKind.Auth }))).toBe(false)
  })

  it('leaves a route failure alone', () => {
    expect(rotatesOn(failure({ scope: EProviderFailureScope.Route }))).toBe(false)
  })
})

describe('nextRotationAccountOf', () => {
  it('takes the next account of the same kind, oldest first after the current one', () => {
    const accounts = [
      account({ id: 'first', createdAt: '2026-01-01T00:00:00.000Z' }),
      account({ id: 'second', createdAt: '2026-02-01T00:00:00.000Z' }),
      account({ id: 'third', createdAt: '2026-03-01T00:00:00.000Z' }),
    ]

    expect(nextIdOf({ accounts, fromAccountId: 'first' })).toBe('second')
    expect(nextIdOf({ accounts, fromAccountId: 'second' })).toBe('third')
  })

  it('wraps around to the oldest account', () => {
    const accounts = [
      account({ id: 'first', createdAt: '2026-01-01T00:00:00.000Z' }),
      account({ id: 'second', createdAt: '2026-02-01T00:00:00.000Z' }),
    ]

    expect(nextIdOf({ accounts, fromAccountId: 'second' })).toBe('first')
  })

  it('never hands a plan account to an api key account', () => {
    const accounts = [
      account({ id: 'plan-a' }),
      account({ id: 'key-a', kind: EAuthKind.ApiKey }),
      account({ id: 'plan-b' }),
    ]

    expect(nextIdOf({ accounts, fromAccountId: 'plan-a' })).toBe('plan-b')
    expect(nextIdOf({ accounts, fromAccountId: 'key-a' })).toBeUndefined()
  })

  it('never hands another provider account of the same kind', () => {
    const accounts = [
      account({ id: 'anthropic', provider: EAuthProvider.Anthropic }),
      account({ id: 'openai', provider: EAuthProvider.OpenAI }),
    ]

    expect(nextIdOf({ accounts, fromAccountId: 'anthropic' })).toBeUndefined()
  })

  it('skips an expired account', () => {
    const accounts = [
      account({ id: 'current' }),
      account({ id: 'expired', status: EAccountStatus.Expired }),
      account({ id: 'fresh', createdAt: '2026-02-01T00:00:00.000Z' }),
    ]

    expect(nextIdOf({ accounts, fromAccountId: 'current' })).toBe('fresh')
  })

  it('skips an account this step already left', () => {
    const accounts = [account({ id: 'a' }), account({ id: 'b' }), account({ id: 'c' })]

    expect(nextIdOf({ accounts, fromAccountId: 'a', tried: ['b'] })).toBe('c')
    expect(nextIdOf({ accounts, fromAccountId: 'a', tried: ['b', 'c'] })).toBeUndefined()
  })

  it('answers nothing when the only account is the current one', () => {
    expect(nextIdOf({ accounts: [account({ id: 'only' })], fromAccountId: 'only' })).toBeUndefined()
  })

  it('answers nothing for a current account that is gone', () => {
    const accounts = [account({ id: 'other' })]

    expect(nextIdOf({ accounts, fromAccountId: 'deleted' })).toBeUndefined()
  })

  it('orders accounts by their creation instant, string or date alike', () => {
    const accounts = [
      account({ id: 'dated', createdAt: new Date('2026-01-15T00:00:00.000Z') }),
      account({ id: 'current', createdAt: '2026-01-01T00:00:00.000Z' }),
    ]

    expect(nextIdOf({ accounts, fromAccountId: 'current' })).toBe('dated')
  })
})
