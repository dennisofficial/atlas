import { describe, expect, it } from 'bun:test'

import { ESandboxWakeFailure } from '@dltech/atlas-core'

import { EPodStart } from '../../sandbox-provider'
import { EWakeFailure, EWakeStage, WakeFailedError } from '../../wake-failure'
import type { Agent37Client } from '../agent37-client'
import { readyAgent37Instance } from '../agent37-ready'
import type { Agent37Instance, Agent37Status } from '../agent37-types'
import { AGENT37_WAKING_LIMIT_MS, agent37WakingLimitOf } from '../agent37-waking-limit'

const MINUTE_MS = 60_000

const instanceOf = (status: Agent37Status): Agent37Instance => ({
  id: 'x27jyfyctr',
  status,
  url: 'https://x27jyfyctr.agent37.app',
})

const unused = async (): Promise<never> => {
  throw new Error('unused')
}

const clientOf = (read: (count: number) => Agent37Status) => {
  const calls: string[] = []
  let count = 0
  const client: Agent37Client = {
    create: unused,
    get: async () => {
      const status = read(count)
      count += 1
      return instanceOf(status)
    },
    list: async () => ({ data: [] }),
    remove: unused,
    sleep: unused,
    start: async ({ id }) => {
      calls.push(`start ${id}`)
      return { id, status: 'waking' }
    },
    resize: unused,
    update: async ({ id }) => {
      calls.push(`update ${id}`)
      return { id, status: 'updating' }
    },
    edit: unused,
    logs: async () => ({
      logs: '',
      truncated: false,
      health: { running: true, restart_count: 0, exit_code: null, oom_suspected: false },
      fetched_at: 0,
    }),
    exec: unused,
    probe: unused,
    signedUrl: unused,
    usage: unused,
    metrics: unused,
    events: unused,
  }
  return { client, calls }
}

const steppingClock = (stepMs: number): (() => number) => {
  let clock = 0
  return () => {
    clock += stepMs
    return clock
  }
}

describe('agent37WakingLimitOf', () => {
  it('fails once the instance has stayed waking for the limit', () => {
    let clock = 0
    const limit = agent37WakingLimitOf({ now: () => clock })

    expect(limit(instanceOf('waking'))).toBeNull()
    clock = AGENT37_WAKING_LIMIT_MS - 1
    expect(limit(instanceOf('waking'))).toBeNull()
    clock = AGENT37_WAKING_LIMIT_MS
    const failure = limit(instanceOf('waking'))

    expect(failure).toBeInstanceOf(WakeFailedError)
    expect(failure?.message).toStartWith('Agent37 kept instance x27jyfyctr waking for 10 min')
    expect(failure?.report).toMatchObject({
      reason: EWakeFailure.Provider,
      stage: EWakeStage.Instance,
      instanceId: 'x27jyfyctr',
      sandboxReason: 'Agent37 kept instance x27jyfyctr waking for 10 min',
    })
    expect(failure?.wakeFailure).toEqual({
      failure: ESandboxWakeFailure.Provider,
      sandboxReason: 'Agent37 kept instance x27jyfyctr waking for 10 min',
    })
  })

  it('starts the count again after any other status', () => {
    let clock = 0
    const limit = agent37WakingLimitOf({ now: () => clock })

    limit(instanceOf('waking'))
    clock = 9 * MINUTE_MS
    limit(instanceOf('starting'))
    clock = 11 * MINUTE_MS
    expect(limit(instanceOf('waking'))).toBeNull()
    clock = 20 * MINUTE_MS
    expect(limit(instanceOf('waking'))).toBeNull()
  })

  it('never bounds the other in-progress statuses', () => {
    let clock = 0
    const limit = agent37WakingLimitOf({ now: () => clock })

    for (const status of ['provisioning', 'starting', 'updating'] as const) {
      expect(limit(instanceOf(status))).toBeNull()
      clock += 60 * MINUTE_MS
      expect(limit(instanceOf(status))).toBeNull()
    }
  })
})

describe('readyAgent37Instance on an instance stuck waking', () => {
  it('fails the wake with a provider failure that names the instance and the minutes', async () => {
    const { client, calls } = clientOf(() => 'waking')

    const failure = await readyAgent37Instance({
      client,
      id: 'x27jyfyctr',
      pollMs: 1,
      monotonicNow: steppingClock(4 * MINUTE_MS),
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(WakeFailedError)
    expect((failure as WakeFailedError).message).toMatch(
      /^Agent37 kept instance x27jyfyctr waking for \d+ min/,
    )
    expect((failure as WakeFailedError).report.reason).toBe(EWakeFailure.Provider)
    expect(calls).toEqual([])
  })

  it('fails a start that leaves the instance waking past the limit', async () => {
    const { client, calls } = clientOf((count) => (count === 0 ? 'sleeping' : 'waking'))

    const failure = await readyAgent37Instance({
      client,
      id: 'x27jyfyctr',
      pollMs: 1,
      monotonicNow: steppingClock(4 * MINUTE_MS),
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(WakeFailedError)
    expect(calls.filter((call) => call.startsWith('update'))).toEqual([])
  })

  it('keeps waiting while the waking status keeps changing to another in-progress one', async () => {
    const { client } = clientOf((count) => {
      if (count >= 8) return 'running'
      return count % 2 === 0 ? 'waking' : 'starting'
    })

    const ready = await readyAgent37Instance({
      client,
      id: 'x27jyfyctr',
      pollMs: 1,
      monotonicNow: steppingClock(6 * MINUTE_MS),
    })

    expect(ready).toBe(EPodStart.Running)
  })
})
