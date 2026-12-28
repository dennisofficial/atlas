import { describe, expect, it } from 'bun:test'

import { eventBodySchema } from '../schema'
import {
  ERunFailureKind,
  ERunRemedy,
  remediesOf,
  runFailureKindOf,
  runFailureKindOfProviderKind,
  runFailureSchema,
  type RunFailure,
} from '../run-failure'
import { EProviderFailureKind } from '../../models/provider-failure'
import { providerLabelOf, runFailureCopy } from '../run-failure-copy'

describe('runFailureKindOf', () => {
  it.each([
    [{ statusCode: 401 }, ERunFailureKind.Delivery],
    [{ statusCode: 401, authorizationDelivered: true }, ERunFailureKind.Auth],
    [{ statusCode: 403 }, ERunFailureKind.ModelDenied],
    [{ providerType: 'permission_error' }, ERunFailureKind.ModelDenied],
    [{ statusCode: 404 }, ERunFailureKind.ModelDenied],
    [{ statusCode: 413 }, ERunFailureKind.RequestTooLarge],
    [{ providerCode: 'context_length_exceeded' }, ERunFailureKind.ContextOverflow],
    [
      {
        statusCode: 400,
        providerCode: '400',
        providerMessage:
          'AI_APICallError: litellm.ContextWindowExceededError: litellm.BadRequestError: litellm._pre_call_checks: Context Window exceeded for given call.\nModel=azure/gpt-4o-mini, Max Input Tokens=128000, Got=179356',
      },
      ERunFailureKind.ContextOverflow,
    ],
    [{ statusCode: 401, authorizationDelivered: false }, ERunFailureKind.Delivery],
    [
      {
        statusCode: 401,
        providerCode: 'invalid_api_key',
        providerMessage: 'Missing Authorization header',
      },
      ERunFailureKind.Delivery,
    ],
    [
      {
        providerId: 'anthropic',
        statusCode: 429,
        providerType: 'rate_limit_error',
        providerMessage: "This request would exceed your account's monthly spend limit.",
      },
      ERunFailureKind.Quota,
    ],
    [
      {
        providerId: 'openai',
        statusCode: 429,
        providerType: 'rate_limit_error',
        providerMessage: "This request would exceed your account's monthly spend limit.",
      },
      ERunFailureKind.RateLimited,
    ],
    [{ providerCode: 'invalid_api_key' }, ERunFailureKind.Auth],
    [{ providerType: 'authentication_error' }, ERunFailureKind.Auth],
    [{ statusCode: 402 }, ERunFailureKind.Delivery],
    [{ statusCode: 402, authorizationDelivered: true }, ERunFailureKind.Quota],
    [{ providerCode: 'billing_hard_limit_reached' }, ERunFailureKind.Quota],
    [{ statusCode: 429 }, ERunFailureKind.RateLimited],
    [{ statusCode: 429, providerCode: 'insufficient_quota' }, ERunFailureKind.Quota],
    [{ statusCode: 503 }, ERunFailureKind.Overloaded],
    [{ statusCode: 529 }, ERunFailureKind.Overloaded],
    [{ providerType: 'overloaded_error' }, ERunFailureKind.Overloaded],
    [{ dropped: true }, ERunFailureKind.Network],
    [{ statusCode: 400 }, ERunFailureKind.Other],
    [{}, ERunFailureKind.Other],
  ])('classifies %j as %s', (input, kind) => {
    expect(runFailureKindOf(input)).toBe(kind)
  })
})

describe('mapping provider kinds to run failure kinds', () => {
  it('covers every provider failure kind', () => {
    for (const kind of Object.values(EProviderFailureKind)) {
      expect(Object.values(ERunFailureKind)).toContain(runFailureKindOfProviderKind(kind))
    }
  })

  it('folds invalid-request and cancelled into Other', () => {
    expect(runFailureKindOfProviderKind(EProviderFailureKind.InvalidRequest)).toBe(
      ERunFailureKind.Other,
    )
    expect(runFailureKindOfProviderKind(EProviderFailureKind.Cancelled)).toBe(ERunFailureKind.Other)
  })
})

describe('runFailureCopy', () => {
  const failure = (kind: ERunFailureKind): RunFailure => ({ kind, message: 'boom' })

  it('names the provider and account for an auth failure', () => {
    const copy = runFailureCopy({
      failure: failure(ERunFailureKind.Auth),
      providerLabel: 'Inference.net',
      accountLabel: 'work',
    })
    expect(copy.title).toBe('Inference.net rejected the API key')
    expect(copy.detail).toBe(
      'Inference.net rejected the API key for work. Update it in Settings → Providers, then retry.',
    )
    expect(copy.remedies[0]).toBe(ERunRemedy.FixCredential)
  })

  it('names the missing provider and carries the model the run wanted', () => {
    const copy = runFailureCopy({
      failure: {
        kind: ERunFailureKind.MissingCredential,
        message: "Your main agent is set to GPT-5, but OpenAI isn't connected.",
      },
      providerLabel: 'OpenAI',
    })
    expect(copy.title).toBe("OpenAI isn't connected")
    expect(copy.detail).toBe(
      "Your main agent is set to GPT-5, but OpenAI isn't connected. Connect OpenAI in Settings → Providers, or pick another model in Settings → Models & Effort, then retry.",
    )
  })

  it('does not claim the key is invalid when a credential was never delivered', () => {
    const copy = runFailureCopy({
      failure: failure(ERunFailureKind.Delivery),
      providerLabel: 'OpenRouter',
      accountLabel: 'work',
    })
    expect(copy.title).not.toContain('rejected')
    expect(copy.detail).toContain('does not mean the stored key is invalid')
    expect(copy.remedies).toEqual([ERunRemedy.FixCredential, ERunRemedy.Retry])
  })

  it('names a model denial without blaming the key', () => {
    const copy = runFailureCopy({
      failure: failure(ERunFailureKind.ModelDenied),
      providerLabel: 'OpenAI',
    })
    expect(copy.detail).toContain('denied access to this model')
    expect(copy.remedies).toEqual([ERunRemedy.Retry, ERunRemedy.SwitchModel])
  })

  it.each([
    'AI_TypeValidationError: Type validation failed: Value: {"type":"error","error":{"message":"Unable to download content from the provided URL before the timeout."}}',
    'Unable to download the file. Please verify the URL and try again.',
    'Error while downloading file. Upstream status code: 429.',
  ])('explains a failed attachment download without blaming the connection: %s', (message) => {
    const copy = runFailureCopy({
      failure: { kind: ERunFailureKind.Network, message },
      providerLabel: 'OpenAI',
    })
    expect(copy.title).toBe('Attachment download failed')
    expect(copy.detail).toBe(
      'OpenAI could not download an attachment. Retry the run or switch models.',
    )
    expect(copy.remedies).toEqual([ERunRemedy.Retry])
  })

  it('does not blame the provider for a stalled run', () => {
    const copy = runFailureCopy({
      failure: {
        kind: ERunFailureKind.Stalled,
        message: 'no progress for 11 minutes: the call was abandoned and recorded as stalled',
      },
      providerLabel: 'Anthropic',
    })
    expect(copy.title).toBe('The run stalled')
    expect(copy.detail).toContain('no progress for 11 minutes')
    expect(`${copy.title} ${copy.detail}`).not.toContain('Anthropic')
    expect(copy.detail).not.toContain('mid-stream')
  })

  it('falls back gracefully without labels', () => {
    const copy = runFailureCopy({ failure: failure(ERunFailureKind.Auth) })
    expect(copy.detail).toContain('this account')
  })

  it('derives the provider label from the provider id', () => {
    expect(providerLabelOf('inference')).toBe('Inference.net')
    expect(providerLabelOf('nope')).toBeUndefined()
  })

  it.each(Object.values(ERunFailureKind))('has copy and remedies for %s', (kind) => {
    const copy = runFailureCopy({ failure: failure(kind) })
    expect(copy.title.length).toBeGreaterThan(0)
    expect(copy.detail.length).toBeGreaterThan(0)
    expect(copy.remedies).toEqual(remediesOf(kind))
    expect(copy.remedies.length).toBeGreaterThan(0)
  })

  it.each([
    [ERunFailureKind.Auth, [ERunRemedy.FixCredential, ERunRemedy.Retry, ERunRemedy.SwitchModel]],
    [ERunFailureKind.Quota, [ERunRemedy.FixCredential, ERunRemedy.Retry, ERunRemedy.SwitchModel]],
    [
      ERunFailureKind.MissingCredential,
      [ERunRemedy.FixCredential, ERunRemedy.Retry, ERunRemedy.SwitchModel],
    ],
    [ERunFailureKind.Delivery, [ERunRemedy.FixCredential, ERunRemedy.Retry]],
    [ERunFailureKind.ModelDenied, [ERunRemedy.Retry, ERunRemedy.SwitchModel]],
    [ERunFailureKind.RateLimited, [ERunRemedy.Retry, ERunRemedy.SwitchModel]],
    [ERunFailureKind.Overloaded, [ERunRemedy.Retry, ERunRemedy.SwitchModel]],
    [ERunFailureKind.Network, [ERunRemedy.Retry]],
    [ERunFailureKind.Stalled, [ERunRemedy.Retry]],
    [ERunFailureKind.ContextOverflow, [ERunRemedy.Compact, ERunRemedy.SwitchModel]],
    [ERunFailureKind.RequestTooLarge, [ERunRemedy.Compact, ERunRemedy.Retry]],
    [ERunFailureKind.ExchangeFault, [ERunRemedy.Retry]],
    [ERunFailureKind.LoopGuard, [ERunRemedy.Retry]],
    [ERunFailureKind.ToolSettlement, [ERunRemedy.Retry]],
    [ERunFailureKind.FinishFault, [ERunRemedy.Retry]],
    [ERunFailureKind.Crashed, [ERunRemedy.Retry]],
    [ERunFailureKind.Other, [ERunRemedy.Retry]],
    [ERunFailureKind.AgentFailed, [ERunRemedy.OpenAgent]],
  ])('orders remedies for %s', (kind, remedies) => {
    expect(remediesOf(kind)).toEqual(remedies)
  })

  it('says a quota failure with a reset time is a usage limit, not missing credits', () => {
    const copy = runFailureCopy({
      failure: {
        kind: ERunFailureKind.Quota,
        message: '429',
        resetAt: '2025-12-01T02:00:00.000Z',
      },
      providerLabel: 'Anthropic',
      accountLabel: 'work',
    })
    expect(copy.title).toBe('work reached its usage limit')
    expect(copy.detail).toContain("has used up its plan's usage")
    expect(copy.detail).not.toContain('credits')
    expect(copy.remedies).toEqual(remediesOf(ERunFailureKind.Quota))
  })

  it('keeps the credits wording for a quota failure with no reset time', () => {
    const copy = runFailureCopy({
      failure: failure(ERunFailureKind.Quota),
      providerLabel: 'OpenAI',
      accountLabel: 'work',
    })
    expect(copy.title).toBe('work is out of credits')
    expect(copy.detail).toContain('no remaining credits')
  })

  it('says the request was too large rather than that the conversation is too long', () => {
    const copy = runFailureCopy({ failure: failure(ERunFailureKind.RequestTooLarge) })

    expect(copy.title).toBe('The request was too large')
    expect(copy.detail).not.toContain('context window')
  })

  it('tells the operator that /rotate gets an over-window session going again', () => {
    const copy = runFailureCopy({ failure: failure(ERunFailureKind.ContextOverflow) })

    expect(copy.title).toBe('The conversation is too long')
    expect(copy.detail).toContain('/rotate')
    expect(copy.detail).toContain('new context')
  })

  it('uses the message for other failures', () => {
    const copy = runFailureCopy({ failure: failure(ERunFailureKind.Other) })
    expect(copy).toEqual({
      title: 'The run failed',
      detail: 'boom',
      remedies: [ERunRemedy.Retry],
    })
  })
})

describe('run-failed schema', () => {
  it('round-trips through the event body schema', () => {
    const body = {
      type: 'run-failed' as const,
      failure: {
        kind: ERunFailureKind.Auth,
        message: 'Invalid API key',
        statusCode: 401,
        providerCode: 'invalid_api_key',
        providerId: 'inference',
        modelId: 'm',
        accountId: 'acct-1',
      },
    }
    expect(eventBodySchema.parse(body)).toEqual(body)
    expect(runFailureSchema.safeParse({ kind: ERunFailureKind.Auth }).success).toBe(false)
  })
})

describe('run-failed hints', () => {
  it('round-trips retryAt and resetAt and the new kinds', () => {
    const body = {
      type: 'run-failed' as const,
      failure: {
        kind: ERunFailureKind.Quota,
        message: 'spend limit',
        retryAt: '2026-10-31T12:00:00.000Z',
        resetAt: '2026-11-01T00:00:00.000Z',
      },
    }
    expect(eventBodySchema.parse(body)).toEqual(body)
    for (const kind of [ERunFailureKind.Delivery, ERunFailureKind.ModelDenied]) {
      const parsed = runFailureSchema.parse({ kind, message: 'x' })
      expect(parsed.kind).toBe(kind)
    }
  })

  it('parses a historical failure without hints', () => {
    const parsed = runFailureSchema.parse({ kind: ERunFailureKind.MissingCredential, message: 'x' })
    expect(parsed).toEqual({ kind: ERunFailureKind.MissingCredential, message: 'x' })
  })
})

describe('run-failure-dismissed schema', () => {
  it('round-trips and rejects a bad seq', () => {
    const body = { type: 'run-failure-dismissed' as const, failureSeq: 7 }
    expect(eventBodySchema.parse(body)).toEqual(body)
    expect(
      eventBodySchema.safeParse({ type: 'run-failure-dismissed', failureSeq: -1 }).success,
    ).toBe(false)
  })

  it('round-trips a child agent ref on a failure', () => {
    const body = {
      type: 'run-failed' as const,
      failure: {
        kind: ERunFailureKind.AgentFailed,
        message: 'x',
        agent: { agentId: 'a1', agentType: 'explore', intent: 'look' },
      },
    }
    expect(eventBodySchema.parse(body)).toEqual(body)
  })
})

describe('unknown failure kinds', () => {
  it('parses an unknown run-failed kind as Other and keeps the event', () => {
    const parsed = eventBodySchema.parse({
      type: 'run-failed',
      failure: { kind: 'from-the-future', message: 'x' },
    })
    expect(parsed).toEqual({
      type: 'run-failed',
      failure: { kind: ERunFailureKind.Other, message: 'x' },
    })
  })

  it('parses an unknown agent-ended failureKind as Other and keeps the event', () => {
    const parsed = eventBodySchema.parse({
      type: 'agent-ended',
      agentId: 'a1',
      agentType: 'explore',
      intent: 'look',
      status: 'failed',
      failureKind: 'from-the-future',
      prose: '',
      turns: 0,
      toolCalls: 0,
    })
    expect(parsed).toMatchObject({ type: 'agent-ended', failureKind: ERunFailureKind.Other })
  })
})
