import { describe, expect, it } from 'bun:test'

import { EWakeFailure, EWakeStage, WakeFailedError } from '../../wake-failure'
import {
  agent37FailedMessageOf,
  agent37WakeFailureOf,
  agent37WakeReasonOf,
} from '../agent37-provider-failure'
import type { Agent37Instance, Agent37Status, Agent37StatusReason } from '../agent37-types'

const START_STAMP_MS = 1_796_236_934_000

const START_TIMEOUT: Agent37StatusReason = {
  code: 'timeout',
  message:
    'The operation timed out before the instance was ready. Try again, and contact support if it persists.',
  detail: 'host operation timed out after 1599557ms',
  operation: 'start',
  at: 1_796_236_934,
}

const instanceOf = (
  status: Agent37Status,
  reason?: Agent37StatusReason | null,
): Agent37Instance => ({
  id: 'inst-1',
  status,
  url: 'https://inst-1.agent37.app',
  ...(reason === undefined ? {} : { status_reason: reason }),
})

describe('agent37WakeReasonOf', () => {
  it('reads the reason off a waking or starting instance', () => {
    expect(agent37WakeReasonOf({ instance: instanceOf('waking', START_TIMEOUT) })).toEqual(
      START_TIMEOUT,
    )
    expect(
      agent37WakeReasonOf({ instance: instanceOf('starting', { code: 'start_failed' }) }),
    ).toEqual({
      code: 'start_failed',
    })
  })

  it('never treats a resize, a create or a running instance as a failed start', () => {
    expect(agent37WakeReasonOf({ instance: instanceOf('updating', START_TIMEOUT) })).toBeNull()
    expect(agent37WakeReasonOf({ instance: instanceOf('provisioning', START_TIMEOUT) })).toBeNull()
    expect(agent37WakeReasonOf({ instance: instanceOf('running', START_TIMEOUT) })).toBeNull()
  })

  it('waits on a waking instance that carries no reason', () => {
    expect(agent37WakeReasonOf({ instance: instanceOf('waking') })).toBeNull()
    expect(agent37WakeReasonOf({ instance: instanceOf('waking', null) })).toBeNull()
  })

  it('counts a reason on an asleep instance only when Agent37 stamped it after the wake began', () => {
    const wakeStartedAtMs = START_STAMP_MS - 1_000
    expect(
      agent37WakeReasonOf({ instance: instanceOf('sleeping', START_TIMEOUT), wakeStartedAtMs }),
    ).toEqual(START_TIMEOUT)
    expect(
      agent37WakeReasonOf({ instance: instanceOf('stopped', START_TIMEOUT), wakeStartedAtMs }),
    ).toEqual(START_TIMEOUT)
  })

  it('counts a reason stamped in the second the wake began', () => {
    const sameSecond = START_STAMP_MS + 900
    expect(
      agent37WakeReasonOf({
        instance: instanceOf('sleeping', START_TIMEOUT),
        wakeStartedAtMs: sameSecond,
      }),
    ).toEqual(START_TIMEOUT)
    expect(
      agent37WakeReasonOf({
        instance: instanceOf('sleeping', START_TIMEOUT),
        wakeStartedAtMs: START_STAMP_MS,
      }),
    ).toEqual(START_TIMEOUT)
  })

  it('leaves a reason stamped a second before the wake began to the start call', () => {
    expect(
      agent37WakeReasonOf({
        instance: instanceOf('sleeping', START_TIMEOUT),
        wakeStartedAtMs: START_STAMP_MS + 1_000 + 1,
      }),
    ).toBeNull()
    expect(
      agent37WakeReasonOf({
        instance: instanceOf('sleeping', START_TIMEOUT),
        wakeStartedAtMs: START_STAMP_MS + 1_000,
      }),
    ).toBeNull()
  })

  it('leaves a stale reason on an asleep instance to the start call', () => {
    expect(
      agent37WakeReasonOf({
        instance: instanceOf('sleeping', START_TIMEOUT),
        wakeStartedAtMs: START_STAMP_MS + 60_000,
      }),
    ).toBeNull()
    expect(agent37WakeReasonOf({ instance: instanceOf('sleeping', START_TIMEOUT) })).toBeNull()
  })

  it('leaves a reason with no timestamp on an asleep instance to the start call', () => {
    expect(
      agent37WakeReasonOf({
        instance: instanceOf('sleeping', { code: 'timeout', operation: 'start' }),
        wakeStartedAtMs: 1,
      }),
    ).toBeNull()
  })
})

describe('agent37FailedMessageOf', () => {
  it('names the code, the operation and the provider message, then the files and the retry', () => {
    expect(agent37FailedMessageOf(START_TIMEOUT)).toBe(
      'Agent37 could not start this sandbox (timeout on start): The operation timed out before the instance was ready. Try again, and contact support if it persists. Your files are safe. Retry, or send a message to try again',
    )
  })

  it('leaves the operation out when Agent37 names none', () => {
    expect(agent37FailedMessageOf({ code: 'start_failed', message: 'It broke.' })).toBe(
      'Agent37 could not start this sandbox (start_failed): It broke. Your files are safe. Retry, or send a message to try again',
    )
  })
})

describe('agent37WakeFailureOf', () => {
  it('reports the provider failure with the operator text and the provider note', () => {
    const failure = agent37WakeFailureOf({
      instance: instanceOf('waking', START_TIMEOUT),
      elapsedMs: 1_600,
    })
    if (!(failure instanceof WakeFailedError)) throw new Error('expected a wake failure')
    expect(
      failure.message.startsWith(`${agent37FailedMessageOf(START_TIMEOUT)}. Nothing ran.`),
    ).toBe(true)
    expect(failure.report).toEqual({
      reason: EWakeFailure.Provider,
      stage: EWakeStage.Instance,
      instanceId: 'inst-1',
      elapsedMs: 1_600,
      retries: 0,
      lastStatus: undefined,
      lastCode: 'timeout',
      error: agent37FailedMessageOf(START_TIMEOUT),
      sandboxReason:
        'The operation timed out before the instance was ready. Try again, and contact support if it persists.',
    })
  })

  it('reports nothing for an instance still on its way', () => {
    expect(agent37WakeFailureOf({ instance: instanceOf('waking'), elapsedMs: 0 })).toBeNull()
  })
})
