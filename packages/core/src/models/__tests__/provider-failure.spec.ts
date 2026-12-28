import { describe, expect, it } from 'bun:test'

import {
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  type ProviderFailureEvidence,
} from '../provider-failure'

import {
  classify,
  GATEWAY_CONTEXT_OVERFLOW,
  MEDIA_DOWNLOAD_TIMEOUT,
} from './provider-failure-fixture'

const { Credential, Route, Request } = EProviderFailureScope
const { Never, Transient } = EProviderRetry
const Kind = EProviderFailureKind

describe('classifying provider failures: the table', () => {
  it.each([
    ['missing key', { delivery: true }, Kind.Delivery, Request, Never],
    [
      'provider says missing auth header',
      {
        statusCode: 401,
        providerCode: 'invalid_api_key',
        providerMessage: 'Missing Authentication header',
      },
      Kind.Delivery,
      Request,
      Never,
    ],
    [
      'no authorization header',
      { statusCode: 401, providerMessage: 'No Authorization header provided' },
      Kind.Delivery,
      Request,
      Never,
    ],
    ['caller abort', { cancelled: true, statusCode: 429 }, Kind.Cancelled, Request, Never],
    [
      '429 usage limit reached',
      { statusCode: 429, usageLimitReached: true, authorizationDelivered: true },
      Kind.Quota,
      Credential,
      Never,
    ],
    [
      '429 usage limit reached with no delivered credential',
      { statusCode: 429, usageLimitReached: true, authorizationDelivered: false },
      Kind.Delivery,
      Request,
      Never,
    ],
    [
      'insufficient_quota',
      { statusCode: 429, providerCode: 'insufficient_quota', authorizationDelivered: true },
      Kind.Quota,
      Credential,
      Never,
    ],
    [
      'billing_hard_limit_reached',
      { statusCode: 400, providerCode: 'billing_hard_limit_reached', authorizationDelivered: true },
      Kind.Quota,
      Credential,
      Never,
    ],
    [
      'payment_required',
      { providerType: 'payment_required', authorizationDelivered: true },
      Kind.Quota,
      Credential,
      Never,
    ],
    [
      '402 with delivered credential',
      { statusCode: 402, authorizationDelivered: true },
      Kind.Quota,
      Credential,
      Never,
    ],
    [
      'invalid_api_key',
      { statusCode: 401, providerCode: 'invalid_api_key', authorizationDelivered: true },
      Kind.Auth,
      Credential,
      Never,
    ],
    [
      'authentication_error',
      { statusCode: 401, providerType: 'authentication_error', authorizationDelivered: true },
      Kind.Auth,
      Credential,
      Never,
    ],
    [
      'invalid_authentication',
      { providerCode: 'invalid_authentication', authorizationDelivered: true },
      Kind.Auth,
      Credential,
      Never,
    ],
    [
      'bare 401 with delivered credential',
      { statusCode: 401, authorizationDelivered: true },
      Kind.Auth,
      Credential,
      Never,
    ],
    [
      'permission_error',
      { statusCode: 403, providerType: 'permission_error' },
      Kind.ModelDenied,
      Route,
      Never,
    ],
    ['generic 403', { statusCode: 403 }, Kind.ModelDenied, Route, Never],
    ['model_not_found', { providerCode: 'model_not_found' }, Kind.ModelDenied, Route, Never],
    ['404', { statusCode: 404 }, Kind.ModelDenied, Route, Never],
    [
      'context_length_exceeded',
      { statusCode: 400, providerCode: 'context_length_exceeded' },
      Kind.ContextOverflow,
      Request,
      Never,
    ],
    [
      'the gateway context window error',
      {
        statusCode: 400,
        providerCode: '400',
        providerMessage: GATEWAY_CONTEXT_OVERFLOW,
        message: GATEWAY_CONTEXT_OVERFLOW,
      },
      Kind.ContextOverflow,
      Request,
      Never,
    ],
    [
      'an openai maximum context length',
      {
        statusCode: 400,
        providerType: 'invalid_request_error',
        providerMessage:
          "This model's maximum context length is 128000 tokens. However, your messages resulted in 179356 tokens.",
      },
      Kind.ContextOverflow,
      Request,
      Never,
    ],
    [
      'an anthropic prompt that is too long',
      {
        statusCode: 400,
        providerType: 'invalid_request_error',
        providerMessage: 'prompt is too long: 208310 tokens > 200000 maximum',
      },
      Kind.ContextOverflow,
      Request,
      Never,
    ],
    [
      'an anthropic input plus output over the limit',
      {
        statusCode: 400,
        providerType: 'invalid_request_error',
        providerMessage:
          'input length and `max_tokens` exceed context limit: 198157 + 21333 > 200000, decrease input length or `max_tokens` and try again',
      },
      Kind.ContextOverflow,
      Request,
      Never,
    ],
    [
      'an openai responses input over the window',
      {
        providerMessage:
          'Your input exceeds the context window of this model. Please adjust your input and try again.',
      },
      Kind.ContextOverflow,
      Request,
      Never,
    ],
    ['413', { statusCode: 413 }, Kind.RequestTooLarge, Request, Never],
    ['429 without hard evidence', { statusCode: 429 }, Kind.RateLimited, Route, Transient],
    ['529', { statusCode: 529 }, Kind.Overloaded, Route, Transient],
    ['503', { statusCode: 503 }, Kind.Overloaded, Route, Transient],
    ['overloaded_error', { providerType: 'overloaded_error' }, Kind.Overloaded, Route, Transient],
    [
      'exact upstream 400 profile',
      {
        statusCode: 400,
        providerMessage: 'The upstream provider returned an error while processing this request.',
      },
      Kind.Overloaded,
      Route,
      Transient,
    ],
    ['dropped connection', { transport: true }, Kind.Network, Route, Transient],
    [
      'media download timeout on a 400',
      {
        statusCode: 400,
        providerType: 'invalid_request_error',
        providerCode: 'invalid_value',
        providerMessage: MEDIA_DOWNLOAD_TIMEOUT,
      },
      Kind.Network,
      Route,
      Transient,
    ],
    [
      'media download timeout on a cancelled request',
      { statusCode: 400, providerMessage: MEDIA_DOWNLOAD_TIMEOUT, cancelled: true },
      Kind.Cancelled,
      Request,
      Never,
    ],
    [
      'media download timeout with a refused key',
      {
        statusCode: 401,
        providerCode: 'invalid_api_key',
        providerMessage: MEDIA_DOWNLOAD_TIMEOUT,
        authorizationDelivered: true,
      },
      Kind.Auth,
      Credential,
      Never,
    ],
    [
      'media download timeout with an exhausted quota',
      {
        statusCode: 429,
        providerCode: 'insufficient_quota',
        providerMessage: MEDIA_DOWNLOAD_TIMEOUT,
        authorizationDelivered: true,
      },
      Kind.Quota,
      Credential,
      Never,
    ],
    [
      'another invalid attachment url',
      {
        statusCode: 400,
        providerType: 'invalid_request_error',
        providerMessage: 'Unable to download content from the provided URL: 404 Not Found.',
      },
      Kind.InvalidRequest,
      Request,
      Never,
    ],
    [
      'a file Anthropic could not download',
      {
        statusCode: 400,
        providerType: 'invalid_request_error',
        providerMessage: 'Unable to download the file. Please verify the URL and try again.',
      },
      Kind.Network,
      Route,
      Transient,
    ],
    [
      'a file download Anthropic timed out on',
      {
        statusCode: 400,
        providerType: 'invalid_request_error',
        providerMessage:
          'The request timed out while trying to download the file. Please try again later.',
      },
      Kind.Network,
      Route,
      Transient,
    ],
    [
      'a file download OpenAI failed without a reason',
      { providerMessage: 'Error while downloading file.' },
      Kind.Network,
      Route,
      Transient,
    ],
    [
      'a file host that rate limited OpenAI',
      { providerMessage: 'Error while downloading file. Upstream status code: 429.' },
      Kind.Network,
      Route,
      Transient,
    ],
    [
      'a file host that failed for OpenAI',
      { providerMessage: 'Error while downloading file. Upstream status code: 503.' },
      Kind.Network,
      Route,
      Transient,
    ],
    [
      'a file host that refused OpenAI',
      {
        statusCode: 400,
        providerMessage: 'Error while downloading file. Upstream status code: 403.',
      },
      Kind.InvalidRequest,
      Request,
      Never,
    ],
    ['stream stall', { stalled: true, transport: true }, Kind.Stalled, Route, Transient],
    ['plain 400', { statusCode: 400 }, Kind.InvalidRequest, Request, Never],
    ['422', { statusCode: 422 }, Kind.InvalidRequest, Request, Never],
    ['local exception', {}, Kind.Other, Request, Never],
  ] satisfies [
    string,
    Partial<ProviderFailureEvidence>,
    EProviderFailureKind,
    EProviderFailureScope,
    EProviderRetry,
  ][])('%s', (_name, evidence, kind, scope, retry) => {
    expect(classify(evidence)).toMatchObject({ kind, scope, retry })
  })
})
