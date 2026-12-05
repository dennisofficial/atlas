import { describe, expect, it } from 'bun:test'

import { EPodStart } from '../../sandbox-provider'
import type { Agent37Client } from '../agent37-client'
import { readyAgent37Instance, type Agent37RunningReport } from '../agent37-ready'
import type { Agent37StatusReason } from '../agent37-types'
import { HEALTHY, clientOf, logsOf, statusesOf } from './agent37-lifecycle.fixtures'

describe('readyAgent37Instance', () => {
  it('starts a sleeping instance and waits for it to run', async () => {
    const { get } = statusesOf(['sleeping', 'running'])
    const { client, started } = clientOf({ get })

    expect(await readyAgent37Instance({ client, id: 'inst-1' })).toBe(EPodStart.Woke)

    expect(started).toEqual(['inst-1'])
  })

  it('reports how long the instance slept before the wake', async () => {
    const sleptAt = 1_796_107_687
    const atMs = sleptAt * 1000 + 7 * 3_600_000
    let reads = 0
    const get: Agent37Client['get'] = async ({ id }) => {
      reads += 1
      return {
        id,
        status: reads === 1 ? 'sleeping' : 'running',
        url: `https://${id}.agent37.app`,
        slept_at: sleptAt,
      }
    }
    const { client } = clientOf({ get })
    const reports: Agent37RunningReport[] = []

    const start = await readyAgent37Instance({
      client,
      id: 'inst-1',
      wallNow: () => atMs,
      onRunning: (report) => void reports.push(report),
    })

    expect(start).toBe(EPodStart.Woke)
    expect(reports[0]?.sleptForMs).toBe(7 * 3_600_000)
  })

  it('reports no sleep for an instance that was already awake', async () => {
    const { get } = statusesOf(['running'])
    const { client } = clientOf({ get })
    const reports: Agent37RunningReport[] = []

    await readyAgent37Instance({
      client,
      id: 'inst-1',
      onRunning: (report) => void reports.push(report),
    })

    expect(reports[0]?.sleptForMs).toBeUndefined()
  })

  it('fails an asleep instance Agent37 stamped with a fresh reason, without calling start', async () => {
    const stampedAt = 1_796_236_934
    const reason: Agent37StatusReason = {
      code: 'timeout',
      operation: 'start',
      message: 'The operation timed out',
      at: stampedAt,
    }
    const { get } = statusesOf(['sleeping'])
    const { client, started } = clientOf({
      get: async (args) => ({ ...(await get(args)), status_reason: reason }),
    })

    const waking = readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: stampedAt * 1000 - 1_000,
    })

    await expect(waking).rejects.toThrow('Agent37 could not start this sandbox (timeout on start)')
    expect(started).toEqual([])
  })

  it('starts an asleep instance whose status reason predates the wake', async () => {
    const stampedAt = 1_796_236_934
    const reason: Agent37StatusReason = { code: 'timeout', operation: 'start', at: stampedAt }
    const { get } = statusesOf(['sleeping', 'running'])
    let reads = 0
    const { client, started } = clientOf({
      get: async (args) => {
        reads += 1
        return { ...(await get(args)), ...(reads === 1 ? { status_reason: reason } : {}) }
      },
    })

    expect(
      await readyAgent37Instance({
        client,
        id: 'inst-1',
        pollMs: 1,
        wakeStartedAtMs: stampedAt * 1000 + 60_000,
      }),
    ).toBe(EPodStart.Woke)
    expect(started).toEqual(['inst-1'])
  })

  it('keeps a start in flight while a read shows waking with an older reason', async () => {
    const reason: Agent37StatusReason = {
      code: 'timeout',
      operation: 'start',
      message: 'The operation timed out',
      at: 1_796_236_934,
    }
    const { get } = statusesOf(['sleeping', 'waking', 'running'])
    let reads = 0
    const { client } = clientOf({
      get: async (args) => {
        reads += 1
        return { ...(await get(args)), ...(reads >= 2 ? { status_reason: reason } : {}) }
      },
    })
    const starting: Agent37Client = { ...client, start: () => new Promise(() => undefined) }

    const waking = readyAgent37Instance({
      client: starting,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: 1_796_236_934_000 + 60_000,
    })

    expect(await waking).toBe(EPodStart.Woke)
  })

  it('repairs a wedged running instance instead of probing it', async () => {
    const { get } = statusesOf(['running'])
    let reads = 0
    const { client, updates, started } = clientOf({
      get,
      logs: () => {
        reads += 1
        return logsOf(reads === 1 ? { ...HEALTHY, running: false, restart_count: 5 } : HEALTHY)
      },
    })

    expect(await readyAgent37Instance({ client, id: 'inst-1' })).toBe(EPodStart.Repaired)

    expect(updates).toEqual(['inst-1'])
    expect(started).toEqual([])
  })
})
