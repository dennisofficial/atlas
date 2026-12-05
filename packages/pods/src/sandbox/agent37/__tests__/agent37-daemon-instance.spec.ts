import { describe, expect, it, setSystemTime } from 'bun:test'

import type { Agent37Status } from '../agent37-client'
import { waitForAgent37Instance } from '../agent37-daemon'
import { agent37WakeFailureOf } from '../agent37-provider-failure'
import { EWakeFailure, WakeFailedError } from '../../wake-failure'
import { clientOf } from './agent37-daemon.fixtures'

describe('waitForAgent37Instance', () => {
  it('waits for the running status without an exec', async () => {
    let calls = 0
    const { client, execs } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => {
        calls += 1
        return calls < 2 ? 'starting' : 'running'
      },
    })
    await waitForAgent37Instance({ client, instanceId: 'inst-1', budgetMs: 10_000 })
    expect(execs).toHaveLength(0)
  })

  it('fails when the instance stops before it runs', async () => {
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => 'stopped',
    })
    await expect(
      waitForAgent37Instance({ client, instanceId: 'inst-1', budgetMs: 10_000 }),
    ).rejects.toThrow('last status "stopped"')
  })

  it('stops waiting on an instance that sleeps instead of reaching running', async () => {
    let reads = 0
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => {
        reads += 1
        return 'sleeping'
      },
    })
    await expect(
      waitForAgent37Instance({ client, instanceId: 'inst-1', pollMs: 1 }),
    ).rejects.toThrow('did not reach a running status; last status "sleeping"')
    expect(reads).toBe(1)
  })

  it('ends the wait on an error status as a provider failure when the caller classifies it', async () => {
    const wireError: Agent37Status = JSON.parse('"error"')
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => wireError,
    })
    const failure = await waitForAgent37Instance({
      client,
      instanceId: 'inst-1',
      pollMs: 1,
      givenUp: ({ instance, waitedMs }) =>
        agent37WakeFailureOf({ instance, elapsedMs: waitedMs, wakeStartedAtMs: Date.now() }),
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(WakeFailedError)
    expect((failure as WakeFailedError).report.reason).toBe(EWakeFailure.Provider)
  })

  it('holds the caller deadline only over the pauses while the status is transient', async () => {
    let reads = 0
    let held = 0
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => {
        reads += 1
        return reads <= 2 ? 'updating' : 'running'
      },
    })
    await waitForAgent37Instance({
      client,
      instanceId: 'inst-1',
      pollMs: 1,
      hold: async (work) => {
        held += 1
        return await work
      },
    })
    expect(held).toBe(2)
  })

  it('fails when Agent37 reports the instance failed instead of waiting on it', async () => {
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => 'failed',
    })
    await expect(
      waitForAgent37Instance({ client, instanceId: 'inst-1', pollMs: 1 }),
    ).rejects.toThrow('last status "failed"')
  })

  it('has no deadline of its own while Agent37 reports a transient status', async () => {
    const startAt = Date.now()
    let calls = 0
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => {
        calls += 1
        setSystemTime(new Date(startAt + calls * 10 * 60_000))
        return calls <= 4 ? 'starting' : 'running'
      },
    })
    try {
      const instance = await waitForAgent37Instance({ client, instanceId: 'inst-1', pollMs: 1 })
      expect(instance.status).toBe('running')
    } finally {
      setSystemTime()
    }
  })
})
