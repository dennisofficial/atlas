import { describe, expect, it, setSystemTime } from 'bun:test'

import { EPodStart } from '../../sandbox-provider'
import { EWakeFailure, EWakeStage, WakeFailedError } from '../../wake-failure'
import type { Agent37Client } from '../agent37-client'
import { readyAgent37Instance } from '../agent37-ready'
import type { Agent37StatusReason } from '../agent37-types'
import {
  START_STAMP_MS,
  START_TIMEOUT,
  START_TIMEOUT_AT,
  clientOf,
  instanceOf,
} from './agent37-provider-stuck-wake.fixtures'

describe('readyAgent37Instance on a provider-stuck wake', () => {
  it('keeps waiting on a waking instance whose reason is from an earlier attempt', async () => {
    const { client, started, updates } = clientOf({
      read: ({ count }) =>
        count < 3 ? instanceOf('waking', START_TIMEOUT) : instanceOf('running'),
    })

    const waking = readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    })

    expect(await waking).toBe(EPodStart.Running)
    expect(started).toEqual([])
    expect(updates).toEqual([])
  })

  it.each(['provisioning', 'starting', 'waking', 'updating', 'restarting'] as const)(
    'waits past 10 minutes of %s with a timeout reason and resolves once Agent37 reports running',
    async (status) => {
      const wakeAt = START_STAMP_MS
      const reason: Agent37StatusReason = { ...START_TIMEOUT, at: START_TIMEOUT_AT + 60 }
      let clock = 0
      let reads = 0
      const { client, started, updates } = clientOf({
        read: () => {
          reads += 1
          setSystemTime(new Date(wakeAt + reads * 6 * 60_000))
          return reads <= 5 ? instanceOf(status, reason) : instanceOf('running')
        },
      })

      try {
        const waking = await readyAgent37Instance({
          client,
          id: 'inst-1',
          pollMs: 1,
          monotonicNow: () => (clock += 6 * 60_000),
          wallNow: () => Date.now(),
          wakeStartedAtMs: wakeAt,
        })

        expect(waking).toBe(EPodStart.Running)
        expect(reads).toBe(6)
        expect(Date.now() - wakeAt).toBeGreaterThanOrEqual(30 * 60_000)
        expect(started).toEqual([])
        expect(updates).toEqual([])
      } finally {
        setSystemTime()
      }
    },
  )

  it('calls off the start call once a read reports the instance running', async () => {
    let starting = false
    let afterStart = 0
    const { client } = clientOf({
      read: () => {
        if (!starting) return instanceOf('sleeping')
        afterStart += 1
        return afterStart >= 2 ? instanceOf('running') : instanceOf('waking')
      },
    })
    const attempts: Array<string | undefined> = []
    const startingClient: Agent37Client = {
      ...client,
      start: async ({ id, retryUntil }) => {
        starting = true
        for (;;) {
          if (retryUntil?.aborted === true) throw new Error('the start was called off')
          attempts.push(id)
          await new Promise((resolve) => setTimeout(resolve, 1))
        }
      },
    }

    const waking = readyAgent37Instance({ client: startingClient, id: 'inst-1', pollMs: 1 })

    expect(await waking).toBe(EPodStart.Woke)
    const atVerdict = attempts.length
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(attempts).toHaveLength(atVerdict)
  })

  it('fails the wake at once when the start leaves the instance asleep with a fresh reason', async () => {
    const { client } = clientOf({
      read: ({ started: startCalled }) =>
        startCalled
          ? instanceOf('sleeping', START_TIMEOUT, START_TIMEOUT_AT)
          : instanceOf('sleeping'),
    })

    const waking = readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    })

    await expect(waking).rejects.toThrow('Agent37 could not start this sandbox')
  })

  it('starts an instance that went to sleep before Agent37 stamped the reason', async () => {
    const { client, started } = clientOf({
      read: ({ started: startCalled }) =>
        startCalled ? instanceOf('running') : instanceOf('sleeping', { ...START_TIMEOUT, at: 1 }),
    })

    const waking = readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    })

    expect(await waking).toBe(EPodStart.Woke)
    expect(started).toEqual(['inst-1'])
  })

  it('starts again when Agent37 puts the instance back to sleep with no fresh reason', async () => {
    let afterStart = 0
    const { client, started } = clientOf({
      read: ({ started: startCalled }) => {
        if (!startCalled) return instanceOf('sleeping')
        afterStart += 1
        return afterStart >= 2 ? instanceOf('running') : instanceOf('sleeping')
      },
    })

    const waking = readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    })

    expect(await waking).toBe(EPodStart.Woke)
    expect(started).toEqual(['inst-1', 'inst-1'])
  })

  it('keeps waiting on a waking instance that carries no reason', async () => {
    let reads = 0
    const { client } = clientOf({
      read: () => {
        reads += 1
        return instanceOf(reads >= 3 ? 'running' : 'waking')
      },
    })

    expect(await readyAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).toBe(EPodStart.Running)
    expect(reads).toBe(3)
  })

  it('never fails a resize', async () => {
    let reads = 0
    const { client } = clientOf({
      read: () => {
        reads += 1
        return instanceOf(reads >= 3 ? 'running' : 'updating')
      },
    })

    expect(await readyAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).toBe(EPodStart.Running)
  })

  it('fails a settled instance that Agent37 reports as failed instead of reporting it running', async () => {
    const { client } = clientOf({ read: () => instanceOf('failed', START_TIMEOUT) })

    const failure = await readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(WakeFailedError)
    expect((failure as WakeFailedError).report).toMatchObject({
      reason: EWakeFailure.Provider,
      stage: EWakeStage.Instance,
    })
  })
})
