import { describe, expect, it } from 'bun:test'

import type { Agent37Client, Agent37Status } from '../agent37-client'
import { waitForAgent37Instance } from '../agent37-daemon'
import { settleAgent37Instance } from '../agent37-lifecycle'
import { AGENT37_POLL_MS } from '../agent37-poll'

const clientOf = (statuses: Agent37Status[]): { client: Agent37Client; times: number[] } => {
  const times: number[] = []
  let index = 0
  const client = {
    get: async ({ id }: { id: string }) => {
      times.push(performance.now())
      const status = statuses[Math.min(index, statuses.length - 1)] ?? 'running'
      index += 1
      return { id, status, url: `https://${id}.agent37.app` }
    },
  } as unknown as Agent37Client
  return { client, times }
}

const gapsOf = (times: number[]): number[] =>
  times.slice(1).map((time, index) => time - (times[index] ?? 0))

describe('Agent37 running poll interval', () => {
  it('is 500 ms, the tightest the poll may go', () => {
    expect(AGENT37_POLL_MS).toBe(500)
  })

  it('polls the running status every 500 ms by default', async () => {
    const { client, times } = clientOf(['starting', 'starting', 'running'])

    await waitForAgent37Instance({ client, instanceId: 'inst-1', budgetMs: 10_000 })

    const [first = 0, second = 0] = gapsOf(times)
    expect(times).toHaveLength(3)
    expect(first).toBeGreaterThanOrEqual(450)
    expect(first).toBeLessThan(900)
    expect(second).toBeLessThan(900)
  })

  it('polls the settle status every 500 ms by default', async () => {
    const { client, times } = clientOf(['updating', 'running'])

    await settleAgent37Instance({ client, id: 'inst-1' })

    const [gap = 0] = gapsOf(times)
    expect(gap).toBeGreaterThanOrEqual(450)
    expect(gap).toBeLessThan(900)
  })
})
