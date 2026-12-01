import { describe, expect, it } from 'bun:test'

import { liveAgent37Client } from '../agent37-client'
import { agent37ExecRetry, agent37RetryDelayMs, agent37RetryDelayOf } from '../agent37-retry'

describe('agent37RetryDelayMs', () => {
  it('waits 1 s, 1 s, 2 s and then 3 s for every further attempt', () => {
    expect([1, 2, 3, 4, 5, 20, 100].map(agent37RetryDelayMs)).toEqual([
      1_000, 1_000, 2_000, 3_000, 3_000, 3_000, 3_000,
    ])
  })
})

describe('agent37RetryDelayOf', () => {
  it('follows the schedule unless the policy fixes a delay', () => {
    expect(agent37RetryDelayOf({ policy: { attempts: 5 }, attempt: 3 })).toBe(2_000)
    expect(agent37RetryDelayOf({ policy: { attempts: 5, delayMs: 7 }, attempt: 3 })).toBe(7)
  })
})

describe('agent37ExecRetry', () => {
  it('keeps an ordinary call waiting about as long as the old 10 attempts of 6 s', () => {
    const waited = Array.from({ length: agent37ExecRetry.attempts - 1 }, (_, index) =>
      agent37RetryDelayMs(index + 1),
    ).reduce((sum, delay) => sum + delay, 0)

    expect(waited).toBeGreaterThanOrEqual(54_000)
  })
})

describe('liveAgent37Client default retry schedule', () => {
  it('waits the first scheduled second instead of 6 s before the second try', async () => {
    let calls = 0
    const fetchImpl = (async () => {
      calls += 1
      return calls === 1
        ? new Response(JSON.stringify({ error: { code: 'try_again' } }), { status: 409 })
        : new Response(JSON.stringify({ id: 'ab12', status: 'running' }), { status: 200 })
    }) as unknown as typeof fetch
    const client = liveAgent37Client({ apiKey: 'k', fetch: fetchImpl })
    const startedAt = performance.now()

    await client.get({ id: 'ab12' })

    const waitedMs = performance.now() - startedAt
    expect(calls).toBe(2)
    expect(waitedMs).toBeGreaterThanOrEqual(900)
    expect(waitedMs).toBeLessThan(2_500)
  })
})
