import { describe, expect, it } from 'bun:test'

import {
  EWakeFailure,
  EWakeStage,
  WakeFailedError,
  type WakeFailureReport,
} from '../../wake-failure'
import type { Agent37InstanceIds } from '../agent37-instances'
import {
  agent37FailedMessageOf,
  agent37FailedNoteOf,
  agent37StartFailureOf,
  agent37WakeFailureOf,
  seedFailedStartOf,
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
  sleptAt?: number | null,
): Agent37Instance => ({
  id: 'inst-1',
  status,
  url: 'https://inst-1.agent37.app',
  ...(reason === undefined ? {} : { status_reason: reason }),
  ...(sleptAt === undefined ? {} : { slept_at: sleptAt }),
})

describe('agent37StartFailureOf', () => {
  it('never fails an instance Agent37 reports as still starting, whatever its reason says', () => {
    for (const status of ['waking', 'starting', 'provisioning', 'restarting', 'updating'])
      expect(
        agent37StartFailureOf({
          status,
          reason: START_TIMEOUT,
          enteredStatusAtMs: START_STAMP_MS,
        }),
      ).toBeNull()
  })

  it('never fails a running instance that carries a reason from an earlier attempt', () => {
    expect(
      agent37StartFailureOf({
        status: 'running',
        reason: START_TIMEOUT,
        enteredStatusAtMs: START_STAMP_MS,
      }),
    ).toBeNull()
  })

  it('never fails an instance that is stopping or deleted, whatever its reason says', () => {
    for (const status of ['stopping', 'deleting', 'deleted'])
      expect(
        agent37StartFailureOf({
          status,
          reason: START_TIMEOUT,
          enteredStatusAtMs: START_STAMP_MS,
        }),
      ).toBeNull()
  })

  it('fails an instance Agent37 reports as failed, with a reason of its own when it gives none', () => {
    expect(
      agent37StartFailureOf({
        status: 'failed',
        reason: START_TIMEOUT,
        enteredStatusAtMs: undefined,
      }),
    ).toEqual(START_TIMEOUT)
    expect(
      agent37StartFailureOf({ status: 'error', reason: null, enteredStatusAtMs: undefined }),
    ).toEqual({ code: 'failed', message: 'Agent37 reports the instance failed' })
  })

  it('fails an instance that went back to sleep after Agent37 stamped the reason', () => {
    expect(
      agent37StartFailureOf({
        status: 'sleeping',
        reason: START_TIMEOUT,
        enteredStatusAtMs: START_STAMP_MS - 1_000,
      }),
    ).toEqual(START_TIMEOUT)
    expect(
      agent37StartFailureOf({
        status: 'stopped',
        reason: START_TIMEOUT,
        enteredStatusAtMs: START_STAMP_MS,
      }),
    ).toEqual(START_TIMEOUT)
  })

  it('counts a reason stamped in the second the instance entered the status', () => {
    expect(
      agent37StartFailureOf({
        status: 'sleeping',
        reason: START_TIMEOUT,
        enteredStatusAtMs: START_STAMP_MS + 900,
      }),
    ).toEqual(START_TIMEOUT)
  })

  it('leaves a reason stamped before the instance entered the status to the next start', () => {
    expect(
      agent37StartFailureOf({
        status: 'sleeping',
        reason: START_TIMEOUT,
        enteredStatusAtMs: START_STAMP_MS + 1_000 + 1,
      }),
    ).toBeNull()
    expect(
      agent37StartFailureOf({
        status: 'sleeping',
        reason: { code: 'timeout', operation: 'start' },
        enteredStatusAtMs: 1,
      }),
    ).toBeNull()
    expect(
      agent37StartFailureOf({
        status: 'sleeping',
        reason: START_TIMEOUT,
        enteredStatusAtMs: undefined,
      }),
    ).toBeNull()
    expect(
      agent37StartFailureOf({ status: 'sleeping', reason: null, enteredStatusAtMs: 1 }),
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
  it('follows the rule: a sleeping instance with a fresh reason has failed its start', () => {
    const failure = agent37WakeFailureOf({
      instance: instanceOf('sleeping', START_TIMEOUT, 1_796_236_900),
      elapsedMs: 1_600,
      wakeStartedAtMs: START_STAMP_MS - 60_000,
    })
    if (!(failure instanceof WakeFailedError)) throw new Error('expected a wake failure')
    expect(failure.message.startsWith(agent37FailedMessageOf(START_TIMEOUT))).toBe(true)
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
      sandboxStatus: 'sleeping',
    })
  })

  it('reports nothing for an instance still on its way, even with a reason on it', () => {
    expect(agent37WakeFailureOf({ instance: instanceOf('waking'), elapsedMs: 0 })).toBeNull()
    expect(
      agent37WakeFailureOf({ instance: instanceOf('waking', START_TIMEOUT), elapsedMs: 0 }),
    ).toBeNull()
  })

  it('reads the sleep the instance entered, not only the wake, when the reason must be stamped', () => {
    expect(
      agent37WakeFailureOf({
        instance: instanceOf('sleeping', START_TIMEOUT, 1_796_236_999),
        elapsedMs: 0,
        wakeStartedAtMs: START_STAMP_MS,
      }),
    ).toBeNull()
  })
})

describe('seedFailedStartOf', () => {
  const seededOf = async (report: WakeFailureReport) => {
    const seeded: Array<{ status: Agent37Status; reason?: string | undefined }> = []
    const instances: Agent37InstanceIds = {
      find: async () => null,
      remember: async () => undefined,
      forget: async () => undefined,
      seedStatus: async ({ status, reason }) => void seeded.push({ status, reason }),
    }
    await seedFailedStartOf({ instances, podSessionId: 'pod-1', report })
    return seeded
  }

  const reportOf = (status: Agent37Status): WakeFailureReport => {
    const failure = agent37WakeFailureOf({
      instance: instanceOf(status, START_TIMEOUT, 1_796_236_900),
      elapsedMs: 0,
      wakeStartedAtMs: START_STAMP_MS - 60_000,
    })
    if (failure === null) throw new Error('expected a wake failure')
    return failure.report
  }

  it('seeds the status Agent37 reported with the failure', async () => {
    for (const status of ['failed', 'sleeping', 'stopped'] as const)
      expect(await seededOf(reportOf(status))).toEqual([
        { status, reason: agent37FailedNoteOf(START_TIMEOUT) },
      ])
  })

  it('seeds nothing when the failure carries no status Agent37 reported', async () => {
    const report = { ...reportOf('sleeping'), sandboxStatus: undefined }
    expect(await seededOf(report)).toEqual([])
    expect(await seededOf({ ...reportOf('sleeping'), sandboxStatus: 'waking' })).toEqual([])
  })
})
