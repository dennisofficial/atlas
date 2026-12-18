import { describe, expect, it } from 'bun:test'

import {
  ECredentialAvailability,
  ECredentialFence,
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  ModelPort,
  toAccountId,
  type Assembled,
  type RetryPolicy,
} from '@dltech/atlas-core'

import { instantRetry, transientFailure } from '../../__tests__/exit-fixture'
import { ModelAdmissionBlockedError } from '../../model/admission-blocked'
import { ModelStreamError } from '../../model/errors'
import type { NormalizeFailure } from '../../model/run-failure'
import { takeModelStepWithRetry, type RetryDeps } from '../retrying-step'
import { attemptModelStep } from '../step-attempt'

const ASSEMBLED: Assembled = { system: [], messages: [] }

const TWO_ATTEMPTS: RetryPolicy = { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 1 }

const blockedError = (): ModelAdmissionBlockedError => {
  const key = { accountId: toAccountId('account-a'), providerId: 'anthropic', modelId: 'opus' }
  return new ModelAdmissionBlockedError({
    block: {
      key,
      snapshot: {
        key,
        availability: ECredentialAvailability.QuotaExhausted,
        revision: { fence: ECredentialFence.Replaced, value: 1 },
        since: '2026-12-15T00:00:00.000Z',
      },
    },
  })
}

const refusal: NormalizeFailure = ({ message }) => ({
  kind: EProviderFailureKind.Other,
  scope: EProviderFailureScope.Request,
  retry: EProviderRetry.Never,
  message,
})

class ThrowingModel extends ModelPort {
  readonly identity = { id: 'throwing', modelId: 'throwing-1' }
  started = 0

  constructor(private readonly error: () => unknown) {
    super()
  }

  step: ModelPort['step'] = () => {
    this.started += 1
    return Promise.reject(this.error())
  }
}

const stepOf = (args: {
  model: ModelPort
  normalizeFailure?: NormalizeFailure
  retry?: RetryDeps
}): ReturnType<typeof takeModelStepWithRetry> =>
  takeModelStepWithRetry({
    model: args.model,
    tools: [],
    onChunk: undefined,
    assembled: ASSEMBLED,
    signal: new AbortController().signal,
    retry: { ...instantRetry, ...args.retry },
    normalizeFailure: args.normalizeFailure ?? transientFailure,
  })

describe('a step that throws', () => {
  it('rethrows the thrown error itself once the attempts are spent', async () => {
    const boom = new Error('boom')
    const model = new ThrowingModel(() => boom)

    await expect(stepOf({ model, retry: { policy: TWO_ATTEMPTS } })).rejects.toBe(boom)
    expect(model.started).toBe(TWO_ATTEMPTS.maxAttempts)
  })

  it('returns a model stream error as a failure carrying its cause', async () => {
    const inner = new Error('socket closed')
    const model = new ThrowingModel(() => new ModelStreamError({ message: 'cut', cause: inner }))

    expect(
      await stepOf({ model, normalizeFailure: refusal, retry: { policy: TWO_ATTEMPTS } }),
    ).toEqual({
      ok: false,
      message: 'cut',
      cause: inner,
    })
  })
})

describe('the message of a thrown attempt', () => {
  const attemptOf = (error: unknown) =>
    attemptModelStep({
      model: new ThrowingModel(() => error),
      tools: [],
      onChunk: undefined,
      assembled: ASSEMBLED,
      signal: new AbortController().signal,
    })

  it('is the error message, without the error name', async () => {
    expect(await attemptOf(new Error('boom'))).toMatchObject({
      ok: false,
      message: 'boom',
      thrown: true,
    })
  })

  it('stringifies anything that is not an error, even with a message field', async () => {
    expect(await attemptOf({ message: 'shaped like an error' })).toMatchObject({
      ok: false,
      message: '[object Object]',
      thrown: true,
    })
  })
})

describe('a step blocked by admission', () => {
  it('returns the block it threw, without retrying', async () => {
    const block = blockedError()
    const model = new ThrowingModel(() => new Error('refused', { cause: block }))

    const attempt = await stepOf({ model, retry: { policy: TWO_ATTEMPTS } })

    expect(attempt.ok).toBe(false)
    if (attempt.ok) throw new Error('the block should not answer')
    expect(attempt.blocked).toBe(block)
    expect(model.started).toBe(1)
  })

  it('finds the block nested in a model stream error', async () => {
    const block = blockedError()
    const cause = new Error('refused', { cause: block })
    const model = new ThrowingModel(() => new ModelStreamError({ message: 'cut', cause }))

    const attempt = await stepOf({ model, retry: { policy: TWO_ATTEMPTS } })

    expect(attempt.ok).toBe(false)
    if (attempt.ok) throw new Error('the block should not answer')
    expect(attempt.blocked).toBe(block)
    expect(model.started).toBe(1)
  })
})

describe('a step sleeping through a clock jump', () => {
  it('cuts the wait short without refunding the attempts it spent', async () => {
    let fire: () => void = () => {}
    const interrupted: boolean[] = []
    const boom = new Error('boom')
    const model = new ThrowingModel(() => boom)

    const attempt = stepOf({
      model,
      retry: {
        policy: TWO_ATTEMPTS,
        clockJumps: {
          onJump: (callback) => {
            fire = () => callback(60_000)
            return () => {}
          },
        },
        sleep: async ({ signal }) => {
          expect(signal.aborted).toBe(false)
          if (interrupted.length === 0) fire()
          interrupted.push(signal.aborted)
        },
      },
    })

    await expect(attempt).rejects.toBe(boom)
    expect(interrupted).toEqual([true])
    expect(model.started).toBe(TWO_ATTEMPTS.maxAttempts)
  })
})
