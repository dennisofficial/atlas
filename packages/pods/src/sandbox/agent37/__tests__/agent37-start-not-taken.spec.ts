import { describe, expect, it } from 'bun:test'

import { EPodStart } from '../../sandbox-provider'
import { Agent37Error, type Agent37Client } from '../agent37-client'
import { readyAgent37Instance } from '../agent37-ready'
import { START_STAMP_MS, clientOf, instanceOf } from './agent37-provider-stuck-wake.fixtures'

describe('readyAgent37Instance on a start that does not take', () => {
  it('fails at once on a refusal the account cannot change', async () => {
    let starts = 0
    const { client } = clientOf({ read: () => instanceOf('sleeping') })
    const refused: Agent37Client = {
      ...client,
      start: async () => {
        starts += 1
        throw new Agent37Error({ status: 409, code: 'capacity_unavailable', retryable: false })
      },
    }

    const failure = await readyAgent37Instance({
      client: refused,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Agent37Error)
    expect((failure as Agent37Error).code).toBe('capacity_unavailable')
    expect(starts).toBe(1)
  })

  it('keeps polling after a start call times out', async () => {
    let starts = 0
    const { client } = clientOf({ read: () => instanceOf(starts >= 2 ? 'running' : 'sleeping') })
    const timingOut: Agent37Client = {
      ...client,
      start: async () => {
        starts += 1
        throw new DOMException('The operation timed out', 'TimeoutError')
      },
    }

    const start = await readyAgent37Instance({
      client: timingOut,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    })

    expect(start).toBe(EPodStart.Woke)
    expect(starts).toBe(2)
  })

  it('reports a refusal that lands after several asleep reads, having started once', async () => {
    let starts = 0
    const { client } = clientOf({ read: () => instanceOf('sleeping') })
    const refusedLater: Agent37Client = {
      ...client,
      start: async () => {
        starts += 1
        await new Promise((resolve) => setTimeout(resolve, 15))
        throw new Agent37Error({ status: 409, code: 'capacity_unavailable', retryable: false })
      },
    }

    const failure = await readyAgent37Instance({
      client: refusedLater,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Agent37Error)
    expect((failure as Agent37Error).code).toBe('capacity_unavailable')
    expect(starts).toBe(1)
  })

  it.each(['sleeping', 'stopped'] as const)(
    'waits out a %s read while the start call is still in flight',
    async (asleep) => {
      let starts = 0
      let answered = false
      const { client } = clientOf({
        read: () => instanceOf(answered ? 'running' : asleep),
      })
      const slowStart: Agent37Client = {
        ...client,
        start: async ({ id }) => {
          starts += 1
          await new Promise((resolve) => setTimeout(resolve, 10))
          answered = true
          return { id, status: 'starting' }
        },
      }

      const start = await readyAgent37Instance({ client: slowStart, id: 'inst-1', pollMs: 1 })

      expect(start).toBe(EPodStart.Woke)
      expect(starts).toBe(1)
    },
  )

  it('never starts a deleted instance', async () => {
    const { client, started } = clientOf({
      read: (seen) => instanceOf(seen.started ? 'running' : 'deleted'),
    })

    await expect(readyAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).rejects.toThrow(
      'agent37 instance inst-1 is deleted instead of running',
    )
    expect(started).toEqual([])
  })

  it('gives up on an instance deleted during its start instead of starting it again', async () => {
    const { client, started } = clientOf({
      read: (seen) => {
        if (!seen.started) return instanceOf('sleeping')
        return instanceOf(started.length === 1 ? 'deleted' : 'running')
      },
    })

    await expect(readyAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).rejects.toThrow(
      'agent37 instance inst-1 woke as "deleted" instead of running',
    )
    expect(started).toEqual(['inst-1'])
  })

  it('re-issues a start at most once per poll window and logs each re-issue once', async () => {
    const startedAt: number[] = []
    const lines: string[] = []
    const { client } = clientOf({
      read: () => instanceOf(startedAt.length >= 3 ? 'running' : 'sleeping'),
    })
    const counting: Agent37Client = {
      ...client,
      start: async ({ id }) => {
        startedAt.push(performance.now())
        return { id, status: 'sleeping' }
      },
    }

    const start = await readyAgent37Instance({
      client: counting,
      id: 'inst-1',
      pollMs: 5,
      wakeStartedAtMs: START_STAMP_MS,
      log: (line) => lines.push(line),
    })

    expect(start).toBe(EPodStart.Woke)
    expect(startedAt).toHaveLength(3)
    expect((startedAt[2] ?? 0) - (startedAt[0] ?? 0)).toBeGreaterThanOrEqual(150)
    expect(lines.filter((line) => line.includes('starting it again'))).toHaveLength(2)
  })
})
