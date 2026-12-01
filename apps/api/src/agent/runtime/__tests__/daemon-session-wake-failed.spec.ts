import { afterEach, describe, expect, it } from 'bun:test'

import { SandboxUnavailableError } from '@dltech/atlas-host'
import { EWakeFailure, EWakeStage, WakeFailedError } from '@dltech/atlas-pods/sandbox/wake-failure'

import type { WakeFailure } from '../daemon-session'
import { closeOpenedSessions, daemonOf, FakeSandbox, sessionOf, until } from './daemon-session-rig'

afterEach(closeOpenedSessions)

const REPORT = {
  reason: EWakeFailure.Deadline,
  stage: EWakeStage.Instance,
  instanceId: 'inst-1',
  elapsedMs: 300_000,
  retries: 60,
  lastStatus: 409,
  lastCode: 'try_again',
  error: 'the sandbox did not finish waking within 5 minutes',
}

const failingWith = async (failure: Error): Promise<WakeFailure[]> => {
  const daemon = daemonOf({ reply: { version: 'v' } })
  const sandbox = new FakeSandbox(() => daemon.url, false)
  sandbox.wakeFailure = failure
  const failures: WakeFailure[] = []
  const { session } = sessionOf({ daemon, sandbox, onWakeFailed: (item) => failures.push(item) })
  await session.endpoint.catch(() => undefined)
  await until(() => failures.length > 0)
  return failures
}

describe('daemonSessionOf wake failure', () => {
  it('hands the provider failure report and the wake time to onWakeFailed', async () => {
    const failures = await failingWith(
      new WakeFailedError({ message: REPORT.error, report: REPORT }),
    )

    expect(failures).toHaveLength(1)
    expect(failures[0]?.report).toEqual(REPORT)
    expect(failures[0]?.wakeMs).toBeGreaterThanOrEqual(0)
  })

  it('reports nothing for a failure that carries no report', async () => {
    const daemon = daemonOf({ reply: { version: 'v' } })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    sandbox.wakeFailure = new SandboxUnavailableError('waking the sandbox was cancelled')
    const failures: WakeFailure[] = []
    const { session } = sessionOf({ daemon, sandbox, onWakeFailed: (item) => failures.push(item) })

    await session.endpoint.catch(() => undefined)

    expect(failures).toEqual([])
  })
})
