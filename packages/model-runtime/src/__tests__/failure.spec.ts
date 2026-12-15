import { describe, expect, it } from 'bun:test'

import { APICallError } from '@ai-sdk/provider'
import { InvalidResponseDataError, StreamProviderError, TypeValidationError } from 'ai'

import { EProviderFailureKind, EProviderRetry } from '@dltech/atlas-core'

import { ModelStreamError, StreamStallError } from '@dltech/atlas-agent'
import { normalizeProviderFailure } from '../failure'
import { never, normalized, NOW_MS, transient } from './normalize-fixture'

const apiError = (args: {
  statusCode?: number
  responseHeaders?: Record<string, string>
}): APICallError =>
  new APICallError({
    message: 'upstream said no',
    url: 'https://api.anthropic.com/v1/messages',
    requestBodyValues: {},
    ...(args.statusCode === undefined ? {} : { statusCode: args.statusCode }),
    ...(args.responseHeaders === undefined ? {} : { responseHeaders: args.responseHeaders }),
  })

const DOWNLOAD_TIMEOUT_MESSAGE =
  'Unable to download content from the provided URL before the timeout. Check that the URL is publicly accessible and responds promptly, or upload the file and provide a file_id instead.'

const providerErrorValue = (message: string): unknown => ({
  type: 'error',
  error: { message, type: 'invalid_request_error', param: 'url', code: 'invalid_value' },
})

const validationFailure = (value: unknown): ModelStreamError =>
  new ModelStreamError({
    message: `Type validation failed: Value: ${JSON.stringify(value)}`,
    cause: new TypeValidationError({ value, cause: new Error('did not match the schema') }),
  })

describe('normalizing whatever the provider threw', () => {
  it('takes the status straight off an api error', () => {
    expect(normalized(apiError({ statusCode: 529 }))).toMatchObject({
      ...transient(EProviderFailureKind.Overloaded),
      statusCode: 529,
    })
  })

  it('reads a bare 429 as rate limited', () => {
    expect(normalized(apiError({ statusCode: 429 }))).toMatchObject({
      ...transient(EProviderFailureKind.RateLimited),
      statusCode: 429,
    })
  })

  it('unwraps the stream error the port wrapped the provider error in', () => {
    const wrapped = new ModelStreamError({
      message: 'overloaded',
      cause: apiError({ statusCode: 529 }),
    })

    expect(normalized(wrapped)).toMatchObject({
      ...transient(EProviderFailureKind.Overloaded),
      statusCode: 529,
    })
  })

  it('reads a stream stall as stalled, even wrapped', () => {
    const stall = new StreamStallError('silent')

    expect(normalized(stall)).toMatchObject(transient(EProviderFailureKind.Stalled))
    expect(normalized(new ModelStreamError({ message: 'x', cause: stall }))).toMatchObject(
      transient(EProviderFailureKind.Stalled),
    )
  })

  const withCode = (code: string, message: string): Error =>
    Object.assign(new Error(message), { code })

  it.each(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'UND_ERR_SOCKET'])(
    'reads code %p as a dropped connection, which has no status',
    (code) => {
      const failure = normalized(withCode(code, 'whatever the runtime worded it'))

      expect(failure).toMatchObject(transient(EProviderFailureKind.Network))
      expect(failure.statusCode).toBeUndefined()
    },
  )

  it('reads the code on the cause of a fetch failure', () => {
    const error = new TypeError('fetch failed', { cause: withCode('UND_ERR_SOCKET', 'closed') })

    expect(normalized(error)).toMatchObject(transient(EProviderFailureKind.Network))
  })

  it.each(['fetch failed', 'socket hang up', 'terminated', 'Connection closed.'])(
    'does not read the bare message %p as a dropped connection',
    (message) => {
      expect(normalized(new Error(message))).toMatchObject(never(EProviderFailureKind.Other))
    },
  )

  it('does not retry a 400 whose message says the session was terminated', () => {
    const error = new APICallError({
      message: 'session terminated by the user',
      url: 'https://api.anthropic.com/v1/messages',
      requestBodyValues: {},
      statusCode: 400,
    })

    expect(normalized(error).retry).toBe(EProviderRetry.Never)
  })

  it('takes the status off a mid-stream provider error', () => {
    const error = new StreamProviderError({ message: 'upstream exploded', statusCode: 500 })

    expect(normalized(error)).toMatchObject({
      ...transient(EProviderFailureKind.Overloaded),
      statusCode: 500,
    })
  })

  it('trusts a mid-stream provider error the provider flagged retryable', () => {
    const error = new StreamProviderError({ message: 'try again', isRetryable: true })

    expect(normalized(error)).toMatchObject(transient(EProviderFailureKind.Network))
  })

  it('retries a provider attachment download timeout, keeping the readable message', () => {
    const failure = normalized(validationFailure(providerErrorValue(DOWNLOAD_TIMEOUT_MESSAGE)))

    expect(failure).toMatchObject(transient(EProviderFailureKind.Network))
    expect(failure.message).toBe(DOWNLOAD_TIMEOUT_MESSAGE)
  })

  it('keeps another refused attachment url permanent', () => {
    const failure = normalized(
      validationFailure(
        providerErrorValue('Unable to download content from the provided URL: 404 Not Found.'),
      ),
    )

    expect(failure).toMatchObject(never(EProviderFailureKind.Other))
    expect(failure.message).toBe('Unable to download content from the provided URL: 404 Not Found.')
  })

  it('keeps an unrelated validation failure permanent, without the serialized value', () => {
    const failure = normalized(
      validationFailure({ type: 'error', error: { message: "Expected 'id' to be a string." } }),
    )

    expect(failure).toMatchObject(never(EProviderFailureKind.Other))
    expect(failure.message).toBe("Expected 'id' to be a string.")
  })

  it('keeps the real API error when validation wraps it', () => {
    const error = new TypeValidationError({ value: {}, cause: apiError({ statusCode: 429 }) })
    expect(normalized(error)).toMatchObject(transient(EProviderFailureKind.RateLimited))
  })

  it('leaves a validation failure without a provider payload as it was', () => {
    expect(normalized(validationFailure(42))).toMatchObject(never(EProviderFailureKind.Other))
  })

  it('refuses invalid response data that is not a truncated stream', () => {
    const error = new InvalidResponseDataError({
      data: {},
      message: "Expected 'id' to be a string.",
    })

    expect(normalized(error)).toMatchObject(never(EProviderFailureKind.Other))
  })

  it('reads an AbortSignal.timeout reason as a dropped connection, even wrapped', () => {
    const timedOut = new DOMException('The operation timed out.', 'TimeoutError')

    expect(normalized(timedOut)).toMatchObject(transient(EProviderFailureKind.Network))
    expect(normalized(new ModelStreamError({ message: 'x', cause: timedOut }))).toMatchObject(
      transient(EProviderFailureKind.Network),
    )
  })

  it('reads an explicit caller abort as cancelled, not a provider fault', () => {
    const aborted = normalizeProviderFailure({
      cause: new DOMException('The operation was aborted.', 'AbortError'),
      cancelled: true,
      nowMs: NOW_MS,
    })

    expect(aborted).toMatchObject(never(EProviderFailureKind.Cancelled))
    expect(aborted.retry).toBe(EProviderRetry.Never)
  })

  it('refuses to call a programming error transient', () => {
    expect(normalized(new TypeError('x.map is not a function'))).toMatchObject(
      never(EProviderFailureKind.Other),
    )
  })

  it('refuses a plain string', () => {
    expect(normalized('something went wrong')).toMatchObject(never(EProviderFailureKind.Other))
  })

  it('walks a cyclic cause chain without looping', () => {
    const first = new Error('first')
    const second = new Error('second', { cause: first })
    Object.assign(first, { cause: second })

    expect(normalized(first)).toMatchObject(never(EProviderFailureKind.Other))
  })

  it('stops looking for a provider error past eight links', () => {
    let cause: unknown = apiError({ statusCode: 529 })
    for (let depth = 0; depth < 9; depth += 1) cause = new Error('wrapper', { cause })

    expect(normalized(cause)).toMatchObject(never(EProviderFailureKind.Other))
  })

  it('reads the Claude plan usage limit as quota with its reset time', () => {
    expect(
      normalized(
        apiError({
          statusCode: 429,
          responseHeaders: {
            'anthropic-ratelimit-unified-status': 'rejected',
            'anthropic-ratelimit-unified-reset': '1764554400',
          },
        }),
      ),
    ).toMatchObject({
      ...never(EProviderFailureKind.Quota),
      statusCode: 429,
      resetAt: '2025-12-01T02:00:00.000Z',
    })
  })

  it('reads the usage-limit headers case-insensitively', () => {
    expect(
      normalized(
        apiError({
          statusCode: 429,
          responseHeaders: {
            'Anthropic-Ratelimit-Unified-Status': 'REJECTED',
            'Anthropic-Ratelimit-Unified-Reset': '1764554400',
          },
        }),
      ).resetAt,
    ).toBe('2025-12-01T02:00:00.000Z')
  })

  it('keeps an allowed unified status rate limited', () => {
    expect(
      normalized(
        apiError({
          statusCode: 429,
          responseHeaders: {
            'anthropic-ratelimit-unified-status': 'allowed',
            'anthropic-ratelimit-unified-reset': '1764554400',
          },
        }),
      ),
    ).toMatchObject(transient(EProviderFailureKind.RateLimited))
  })

  it('falls back to the retry-after instant when the reset header is missing', () => {
    expect(
      normalized(
        apiError({
          statusCode: 429,
          responseHeaders: {
            'anthropic-ratelimit-unified-status': 'rejected',
            'retry-after': '120',
          },
        }),
      ).resetAt,
    ).toBe(new Date(NOW_MS + 120_000).toISOString())
  })

  it('normalizes the same failure object once, so a later clock never recomputes a hint', () => {
    const error = apiError({ statusCode: 429, responseHeaders: { 'retry-after': '30' } })

    const first = normalized(error, 1_000_000)
    const later = normalized(error, 9_000_000)

    expect(later).toBe(first)
  })
})
