import { describe, expect, it, setSystemTime } from 'bun:test'

import { EPodStart } from '../../sandbox-provider'
import { Agent37Error, type Agent37Client } from '../agent37-client'
import {
  AGENT37_WEDGED_RESTARTS,
  agent37SleptForMsOf,
  agent37StartOf,
  agent37WedgedOf,
  settleAgent37Instance,
  sleepAgent37Instance,
} from '../agent37-lifecycle'
import { HEALTHY, clientOf, logsOf, statusesOf } from './agent37-lifecycle.fixtures'

describe('agent37WedgedOf', () => {
  it('is true only for a stopped container that has crash-looped past the threshold', () => {
    expect(agent37WedgedOf(null)).toBe(false)
    expect(agent37WedgedOf(HEALTHY)).toBe(false)
    expect(agent37WedgedOf({ ...HEALTHY, running: false, restart_count: 2 })).toBe(false)
    expect(
      agent37WedgedOf({ ...HEALTHY, running: false, restart_count: AGENT37_WEDGED_RESTARTS }),
    ).toBe(true)
  })
})

describe('settleAgent37Instance', () => {
  it('waits through a resize that leaves the instance updating', async () => {
    const { get, reads } = statusesOf(['updating', 'updating', 'running'])
    const { client } = clientOf({ get })

    const instance = await settleAgent37Instance({ client, id: 'inst-1', pollMs: 1 })

    expect(instance.status).toBe('running')
    expect(reads()).toBe(3)
  })

  it('keeps waiting on a transient status past any budget of its own until Agent37 settles it', async () => {
    const startAt = Date.now()
    let reads = 0
    const get: Agent37Client['get'] = async ({ id }) => {
      reads += 1
      setSystemTime(new Date(startAt + reads * 10 * 60_000))
      return { id, status: reads <= 4 ? 'updating' : 'running', url: '' }
    }
    const { client } = clientOf({ get })

    try {
      const instance = await settleAgent37Instance({ client, id: 'inst-1', pollMs: 1 })

      expect(instance.status).toBe('running')
      expect(reads).toBe(5)
    } finally {
      setSystemTime()
    }
  })

  it('fails with the status it stayed in when the caller gives it a budget', async () => {
    const { get } = statusesOf(['updating'])
    const { client } = clientOf({ get })

    await expect(
      settleAgent37Instance({ client, id: 'inst-1', budgetMs: 5, pollMs: 1 }),
    ).rejects.toThrow('stayed updating for 0s instead of settling')
  })
})

describe('sleepAgent37Instance', () => {
  it('settles a resized instance before it sleeps it, once', async () => {
    const { get } = statusesOf(['updating', 'updating', 'running'])
    const { client, slept, updates } = clientOf({ get })

    await sleepAgent37Instance({ client, id: 'inst-1', pollMs: 1 })

    expect(slept).toEqual(['inst-1'])
    expect(updates).toEqual([])
  })

  it('repairs a crash-looping container before it sleeps it', async () => {
    const { get } = statusesOf(['running'])
    let reads = 0
    const { client, slept, updates } = clientOf({
      get,
      logs: () => {
        reads += 1
        return logsOf(reads === 1 ? { ...HEALTHY, running: false, restart_count: 5 } : HEALTHY)
      },
    })

    await sleepAgent37Instance({ client, id: 'inst-1' })

    expect(updates).toEqual(['inst-1'])
    expect(slept).toEqual(['inst-1'])
  })

  it('does nothing for an instance that is already asleep', async () => {
    const { get } = statusesOf(['sleeping'])
    const { client, slept, updates } = clientOf({ get })

    await sleepAgent37Instance({ client, id: 'inst-1' })

    expect(slept).toEqual([])
    expect(updates).toEqual([])
  })

  it('does nothing for an instance the platform already stopped', async () => {
    const { get } = statusesOf(['stopped'])
    const { client, slept, updates } = clientOf({ get })

    await sleepAgent37Instance({ client, id: 'inst-1' })

    expect(slept).toEqual([])
    expect(updates).toEqual([])
  })

  it.each(['failed', 'deleted'] as const)('does nothing for a %s instance', async (status) => {
    const { get } = statusesOf([status])
    const { client, slept, updates } = clientOf({ get })

    await sleepAgent37Instance({ client, id: 'inst-1' })

    expect(slept).toEqual([])
    expect(updates).toEqual([])
  })

  it('treats an instance that vanished as already asleep', async () => {
    const get: Agent37Client['get'] = async () => {
      throw new Agent37Error({ status: 404, code: 'not_found', retryable: false })
    }
    const { client, slept } = clientOf({ get })

    await expect(sleepAgent37Instance({ client, id: 'inst-1' })).resolves.toBeUndefined()
    expect(slept).toEqual([])
  })
})

describe('agent37SleptForMsOf', () => {
  it.each(['sleeping', 'stopped'] as const)(
    'measures the sleep from slept_at of a %s instance',
    (status) => {
      const instance = { id: 'inst-1', status, url: '', slept_at: 1_796_107_687 }
      expect(agent37SleptForMsOf({ instance, atMs: 1_796_107_687_000 + 900_000 })).toBe(900_000)
    },
  )

  it.each(['running', 'deleted'] as const)('answers undefined for a %s instance', (status) => {
    const instance = { id: 'inst-1', status, url: '', slept_at: 1_796_107_687 }
    expect(agent37SleptForMsOf({ instance, atMs: 1_796_200_000_000 })).toBeUndefined()
  })

  it('answers undefined for an instance with no slept_at', () => {
    const instance = { id: 'inst-1', status: 'sleeping' as const, url: '' }
    expect(agent37SleptForMsOf({ instance, atMs: 1_796_200_000_000 })).toBeUndefined()
  })
})

describe('agent37StartOf', () => {
  it('reports a fresh instance as created over anything else', () => {
    expect(agent37StartOf({ created: true, ready: EPodStart.Repaired, repairedLater: true })).toBe(
      EPodStart.Created,
    )
  })

  it('reports a repair over the wake that preceded it', () => {
    expect(agent37StartOf({ created: false, ready: EPodStart.Woke, repairedLater: true })).toBe(
      EPodStart.Repaired,
    )
  })

  it('keeps the ready verdict when nothing was repaired later', () => {
    expect(agent37StartOf({ created: false, ready: EPodStart.Running, repairedLater: false })).toBe(
      EPodStart.Running,
    )
  })
})
