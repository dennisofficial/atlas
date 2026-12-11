import { describe, expect, it } from 'bun:test'

import { EAuthKind, EEffort, toAccountId, UnknownModelRefError } from '@dltech/atlas-core'

import { createAgentModel, MissingCredentialsError } from '../create-agent-model'

describe('createAgentModel', () => {
  it('builds a port for a provider and a model id', () => {
    const model = createAgentModel({ name: 'anthropic/claude-haiku-4-5', auth: { apiKey: 'k' } })

    expect(model.identity.id).toBe('anthropic')
  })

  it('accepts a credentials port in place of an api key', () => {
    const model = createAgentModel({
      name: 'anthropic/claude-haiku-4-5',
      auth: {
        read: async () => ({ kind: EAuthKind.ApiKey, accountId: toAccountId('sdk'), apiKey: 'k' }),
        discard: async () => {},
      },
      effort: EEffort.High,
    })

    expect(model.identity.id).toBe('anthropic')
  })

  it('throws an unknown-ref error for a name with no separator', () => {
    expect(() => createAgentModel({ name: 'no-separator', auth: { apiKey: 'k' } })).toThrow(
      UnknownModelRefError,
    )
  })

  it('throws a named error when it has no auth', () => {
    expect(() => createAgentModel({ name: 'anthropic/claude-haiku-4-5' })).toThrow(
      MissingCredentialsError,
    )
  })
})
