import { describe, expect, it } from 'bun:test'

import {
  ESandboxWakeFailure,
  SandboxUnavailableError,
  sandboxWakeFailureOf,
} from '@dltech/atlas-core'

import { EWakeFailure, EWakeStage, WakeFailedError } from '../wake-failure'

const failedWake = (args: { reason: EWakeFailure; sandboxReason?: string }): WakeFailedError =>
  new WakeFailedError({
    message: 'the wake failed',
    report: {
      reason: args.reason,
      stage: EWakeStage.Instance,
      instanceId: 'i-1',
      elapsedMs: 10,
      retries: 0,
      lastStatus: undefined,
      lastCode: undefined,
      error: 'the wake failed',
      sandboxReason: args.sandboxReason,
    },
  })

describe('WakeFailedError', () => {
  it('is the unavailable sandbox every caller already handles', () => {
    const error = failedWake({ reason: EWakeFailure.Error })

    expect(error).toBeInstanceOf(SandboxUnavailableError)
    expect(error.name).toBe('SandboxUnavailableError')
    expect(error.message).toStartWith('the wake failed. Nothing ran. ')
  })

  it.each([
    [EWakeFailure.Deadline, ESandboxWakeFailure.Deadline],
    [EWakeFailure.Error, ESandboxWakeFailure.Error],
    [EWakeFailure.Provider, ESandboxWakeFailure.Provider],
  ])('hands the %s side to whoever reads the wake failure', (reason, failure) => {
    expect(sandboxWakeFailureOf(failedWake({ reason }))).toStrictEqual({ failure })
  })

  it("carries the provider's own message", () => {
    const error = failedWake({ reason: EWakeFailure.Provider, sandboxReason: 'no capacity' })

    expect(sandboxWakeFailureOf(error)).toStrictEqual({
      failure: ESandboxWakeFailure.Provider,
      sandboxReason: 'no capacity',
    })
  })
})
